package com.todomana.app

import android.content.Context
import android.annotation.SuppressLint
import android.database.Cursor
import android.database.CursorWindow
import android.database.DatabaseErrorHandler
import android.database.sqlite.SQLiteCursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteStatement
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Base SQLite du téléphone. Les tables sont les mêmes que sous Windows (src/windows/db.ts) : assets/schema.json est écrit
 * par scripts/android.mjs, d'après src/coeur/schema.ts. L'écran, les widgets et les rappels passent tous par ici.
 */
class Donnees private constructor(private val context: Context, fichier: String?) {
  class Table(val local: Boolean, val columns: Map<String, String>)

  val tables: Map<String, Table>
  private val db: SQLiteDatabase
  /** Vrai quand ce téléphone est lié à un compte dont la sauvegarde en ligne est activée : les modifications entrent alors dans la file d'envoi. */
  var linked = false; private set
  /** Compte les modifications, d'où qu'elles viennent. */
  @Volatile var rev = 0; private set
  /** Chaque écran ouvert : lui-même, puis ce qu'il faut faire des modifications des autres. */
  private val listeners = LinkedHashMap<Any, (JSONArray, Int) -> Unit>()

  init {
    widen()
    val schema = JSONObject(context.assets.open("schema.json").bufferedReader().use { it.readText() })
    tables = schema.keys().asSequence().associateWith { t ->
      val o = schema.getJSONObject(t); val c = o.getJSONObject("columns")
      Table(o.getBoolean("local"), c.keys().asSequence().associateWith { c.getString(it) })
    }
    // Par défaut, Android efface une base abîmée. On préfère le dire et ne rien perdre.
    val keep = DatabaseErrorHandler { throw IllegalStateException(dit("La base de données est abîmée.", "The database is damaged.", "La base de datos está dañada.")) }
    db = if (fichier == null) SQLiteDatabase.create(null)
    else SQLiteDatabase.openDatabase(context.getDatabasePath(fichier).also { it.parentFile?.mkdirs() }.path, null, SQLiteDatabase.CREATE_IF_NECESSARY or SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING, keep)
    db.rawQuery("PRAGMA quick_check", null).use { if (!it.moveToFirst() || it.getString(0) != "ok") throw IllegalStateException(dit("La base de données est abîmée.", "The database is damaged.", "La base de datos está dañada.")) }
    // En une fois : tout ou rien, et une seule liaison avec la base, qui voit donc les tables à peine créées.
    transaction {
      for ((t, d) in tables) {
        db.execSQL("CREATE TABLE IF NOT EXISTS $t (id TEXT PRIMARY KEY, ${d.columns.entries.joinToString(", ") { (c, k) -> "\"$c\" ${sqlType(k)}" }})")
        val have = db.rawQuery("PRAGMA table_info($t)", null).use { c -> buildSet { while (c.moveToNext()) add(c.getString(1)) } }
        for ((c, k) in d.columns) if (c !in have) db.execSQL("ALTER TABLE $t ADD COLUMN \"$c\" ${sqlType(k)}")
      }
      db.execSQL("CREATE TABLE IF NOT EXISTS cloud (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
      db.execSQL("CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL)")
    }
    linked = get("user").isNotEmpty()
  }
  private fun sqlType(k: String) = when (k) { "num", "num?" -> "REAL"; "bool" -> "INTEGER"; else -> "TEXT" }

  // ---------------------------------------------------------------- lecture

  /** Toutes les lignes d'une table, avec les valeurs par défaut de src/coeur/schema.ts. */
  @Synchronized fun rows(table: String): Map<String, JSONObject> {
    val cols = tables.getValue(table).columns.entries.toList()
    return wide("SELECT id, ${cols.joinToString(", ") { "\"${it.key}\"" }} FROM $table").use { c ->
      val out = LinkedHashMap<String, JSONObject>()
      while (c.moveToNext()) {
        val row = JSONObject().put("id", c.getString(0))
        cols.forEachIndexed { i, (name, kind) -> row.put(name, value(c, i + 1, kind)) }
        out[c.getString(0)] = row
      }
      out
    }
  }
  /** Android lit une base par une fenêtre de 2 Mo, et s'arrête sur une ligne plus lourde : une longue note, ou une liste de plusieurs milliers de tâches dans la Corbeille. Une fenêtre plus grande ne prend que la place qui sert. */
  private fun wide(sql: String): Cursor = db.rawQuery(sql, null).also { if (Build.VERSION.SDK_INT >= 28) (it as SQLiteCursor).window = CursorWindow("todomana", WINDOW) }
  private fun value(c: Cursor, i: Int, kind: String): Any = when (kind) {
    "text" -> c.getString(i) ?: ""
    "bool" -> !c.isNull(i) && c.getLong(i) != 0L
    "num" -> if (c.isNull(i)) 0.0 else c.getDouble(i)
    "num?" -> if (c.isNull(i)) JSONObject.NULL else c.getDouble(i)
    else -> c.getString(i) ?: JSONObject.NULL
  }
  /** Seulement les tables demandées ; sans rien demander, toutes. */
  @Synchronized fun state(vararg names: String): Etat = Etat((if (names.isEmpty()) tables.keys else names.toSet()).associateWith { LinkedHashMap(rows(it)) })

  // ---------------------------------------------------------------- écriture

  /** Enregistre toutes les modifications, ou aucune. « queue » : elles doivent aussi partir en ligne. */
  @Synchronized fun write(ops: JSONArray, queue: Boolean) {
    transaction {
      for (i in 0 until ops.length()) {
        val op = ops.getJSONObject(i); val table = op.getString("table"); val id = op.getString("id")
        val cols = (tables[table] ?: throw IllegalArgumentException("Table inconnue")).columns
        if (op.isNull("set")) { db.delete(table, "id = ?", arrayOf(id)); continue }
        val set = op.getJSONObject("set"); val names = set.keys().asSequence().toList()
        if (names.any { it !in cols }) throw IllegalArgumentException("Colonne inconnue : $table")
        // Pas de « ON CONFLICT DO UPDATE » : le SQLite d'Android 8 à 10 ne le connaît pas.
        val done = if (names.isEmpty()) exists(table, id) else db.compileStatement("UPDATE $table SET ${names.joinToString(", ") { "\"$it\" = ?" }} WHERE id = ?").use { s ->
          names.forEachIndexed { n, c -> bind(s, n + 1, set.get(c)) }; s.bindString(names.size + 1, id); s.executeUpdateDelete() > 0
        }
        if (!done) db.compileStatement("INSERT INTO $table (id${names.joinToString("") { ", \"$it\"" }}) VALUES (?${", ?".repeat(names.size)})").use { s ->
          s.bindString(1, id); names.forEachIndexed { n, c -> bind(s, n + 2, set.get(c)) }; s.executeInsert()
        }
      }
      if (queue && linked) enqueue(ops)
    }
  }
  private fun exists(table: String, id: String) = db.rawQuery("SELECT 1 FROM $table WHERE id = ?", arrayOf(id)).use { it.moveToFirst() }
  private fun bind(s: SQLiteStatement, i: Int, v: Any?) = when (v) {
    null, JSONObject.NULL -> s.bindNull(i)
    is Boolean -> s.bindLong(i, if (v) 1 else 0)
    is Number -> s.bindDouble(i, v.toDouble())
    else -> s.bindString(i, v.toString())
  }
  private inline fun transaction(work: () -> Unit) { db.beginTransactionNonExclusive(); try { work(); db.setTransactionSuccessful() } finally { db.endTransaction() } }

  /**
   * Enregistre et prévient les autres écrans. « from » : l'écran d'où vient la modification, qui la connaît déjà.
   * « rev » compte tout : une page à qui il en manque une, parce qu'elle dormait, relit ses données.
   */
  fun change(ops: JSONArray, from: Any? = null, queue: Boolean = true) {
    if (ops.length() == 0) return
    val told: List<(JSONArray, Int) -> Unit>
    synchronized(this) { write(ops, queue); rev++; told = listeners.filterKeys { it !== from }.values.toList() }
    told.forEach { it(ops, rev) }
  }
  @Synchronized fun listen(who: Any, f: (JSONArray, Int) -> Unit) { listeners[who] = f }
  @Synchronized fun unlisten(who: Any) { listeners.remove(who) }

  // ---------------------------------------------------------------- compte : repères et file d'envoi, comme src/windows/db.ts

  private fun enqueue(ops: JSONArray) {
    for (i in 0 until ops.length()) { val op = ops.getJSONObject(i); if (!tables.getValue(op.getString("table")).local) db.execSQL("INSERT INTO outbox (op) VALUES (?)", arrayOf(op.toString())) }
  }
  @Synchronized fun outbox(): Pair<Long, JSONArray> = wide("SELECT seq, op FROM outbox ORDER BY seq").use { c -> var last = 0L; val ops = JSONArray(); while (c.moveToNext()) { last = c.getLong(0); ops.put(JSONObject(c.getString(1))) }; last to ops }
  @Synchronized fun outboxDone(upTo: Long) = db.execSQL("DELETE FROM outbox WHERE seq <= ?", arrayOf(upTo))
  @Synchronized fun get(key: String): String = db.rawQuery("SELECT value FROM cloud WHERE key = ?", arrayOf(key)).use { if (it.moveToFirst()) it.getString(0) else "" }
  @Synchronized fun put(key: String, value: String) { if (value.isEmpty()) db.delete("cloud", "key = ?", arrayOf(key)) else db.execSQL("INSERT OR REPLACE INTO cloud (key, value) VALUES (?, ?)", arrayOf(key, value)) }
  @Synchronized fun marks(): JSONObject = db.rawQuery("SELECT key, value FROM cloud", null).use { c -> JSONObject().apply { while (c.moveToNext()) put(c.getString(0), c.getString(1)) } }
  /** Après « Effacer mes données » : SQLite garde des restes de ce qui est supprimé, dans ses pages libres et son journal. On refait la base sans eux. */
  @Synchronized fun purge() { for (sql in listOf("VACUUM", "PRAGMA wal_checkpoint(TRUNCATE)")) runCatching { db.rawQuery(sql, null).use { it.moveToFirst() } } }
  @Synchronized fun link(user: String) { unlink(); put("user", user); linked = true }
  @Synchronized fun unlink() { db.execSQL("DELETE FROM outbox"); db.execSQL("DELETE FROM cloud WHERE key IN ('user', 'merged', 'refused', 'last') OR key LIKE 'file:%'"); linked = false }
  /** Première réunion faite : la file repart avec ce que l'espace en ligne n'a pas encore. */
  @Synchronized fun merged(up: JSONArray) = transaction { db.execSQL("DELETE FROM outbox"); enqueue(up); put("merged", "1") }
  fun close() = db.close()

  companion object {
    private const val WINDOW = 64L shl 20
    /** Android 8 n'a pas de quoi le demander pour une lecture : il garde sa taille dans une valeur commune. */
    @SuppressLint("PrivateApi", "SoonBlockedPrivateApi") private fun widen() { if (Build.VERSION.SDK_INT < 28) runCatching { CursorWindow::class.java.getDeclaredField("sCursorWindowSize").apply { isAccessible = true }.setInt(null, WINDOW.toInt()) } }
    @Volatile private var one: Donnees? = null
    fun of(context: Context): Donnees = one ?: synchronized(this) { one ?: Donnees(context.applicationContext, "todomana.db").also { one = it } }
    /** Pour les essais : une base vide, en mémoire, à la place de la vraie. */
    fun forTests(context: Context): Donnees = Donnees(context.applicationContext, null).also { one = it }
  }
}

/** Les données en mémoire : table, identifiant, ligne. Les règles de Regles.kt travaillent dessus. */
class Etat(val tables: Map<String, MutableMap<String, JSONObject>>) {
  fun all(table: String): Collection<JSONObject> = tables[table]?.values ?: emptyList()
  fun row(table: String, id: String?): JSONObject? = id?.let { tables[table]?.get(it) }
  /** Un réglage de src/coeur/settings.ts, ou sa valeur par défaut. */
  @Suppress("UNCHECKED_CAST") fun <T : Any> setting(key: String, default: T): T {
    val raw = row("settings", key)?.optString("value") ?: return default
    val v = runCatching { JSONArray("[$raw]").get(0) }.getOrNull()
    return if (v != null && v::class == default::class) v as T else default
  }
}
fun JSONObject.text(key: String): String? = if (isNull(key)) null else optString(key).ifEmpty { null }
