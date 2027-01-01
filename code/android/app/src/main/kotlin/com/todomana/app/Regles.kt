package com.todomana.app

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Les règles dont les widgets et les rappels ont besoin quand l'écran de Todo Mana est fermé. Elles viennent de src/coeur
 * (actions.ts, dates.ts, colors.ts, views.ts) et donnent les mêmes résultats : « tests/coeur/android.test.ts » écrit des
 * exemples avec le code commun, « RegleTest » les rejoue ici. Toute règle changée là-bas doit l'être ici.
 */
object Regles {
  private val MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")
  private val STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)
  const val DEFAULT_LIST = "tasks"
  /** Durée proposée quand la personne demande « Répéter » sans en avoir choisi une. */
  const val AGAIN = 2

  fun minute(at: LocalDateTime = LocalDateTime.now()): String = at.format(MINUTE)
  fun today(): String = LocalDate.now().toString()
  fun stamp(at: Instant): String = STAMP.format(at)
  fun millis(minute: String): Long = LocalDateTime.parse(minute, MINUTE).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
  fun inMinutes(n: Int, now: LocalDateTime): String = minute(now.plusMinutes(n.toLong()))

  fun op(table: String, id: String, set: Map<String, Any?>?): JSONObject = JSONObject().put("table", table).put("id", id).put("set", set?.let { s -> JSONObject().apply { s.forEach { (k, v) -> put(k, v ?: JSONObject.NULL) } } } ?: JSONObject.NULL)
  fun sorted(rows: Collection<JSONObject>): List<JSONObject> = rows.sortedWith(compareBy<JSONObject> { it.optDouble("position", 0.0) }.thenBy { it.optString("created_at") })
  fun steps(s: Etat, task: String) = sorted(s.all("steps")).filter { it.optString("task_id") == task }

  // ---------------------------------------------------------------- dates

  /** Prochaine échéance d'une tâche répétée : après l'échéance actuelle, et jamais dans le passé. Un rythme inconnu ne bouge pas. */
  fun nextDue(due: String, repeat: String, today: String, day: Int?): String = Rythme.read(repeat)?.copy(until = null, left = null)?.next(due, today, day) ?: due
  /** Une tâche répétée sans échéance revient à faire ce jour-là : le jour suivant du rythme, le 1er du mois ou le 1er janvier. */
  fun returnDay(done: String, repeat: String): String = when (repeat) {
    "mois" -> LocalDate.parse(done).withDayOfMonth(1).plusMonths(1).toString()
    "an" -> LocalDate.of(LocalDate.parse(done).year + 1, 1, 1).toString()
    else -> nextDue(done, repeat, done, null)
  }
  fun dayLabel(iso: String, today: String): String {
    val d = LocalDate.parse(iso.take(10)); val t = LocalDate.parse(today)
    return when (ChronoUnit.DAYS.between(t, d)) { 0L -> dit("Aujourd’hui", "Today", "Hoy"); 1L -> dit("Demain", "Tomorrow", "Mañana"); -1L -> dit("Hier", "Yesterday", "Ayer"); else -> Langue.day(d, d.year != t.year) }
  }
  fun span(n: Int): String {
    if (n < 60) return "$n ${if (n > 1) dit("minutes", "minutes", "minutos") else dit("minute", "minute", "minuto")}"; val h = n / 60; val m = n % 60
    return "$h ${if (h > 1) dit("heures", "hours", "horas") else dit("heure", "hour", "hora")}${if (m > 0) dit(" %02d".format(m), " $m min", " $m min") else ""}"
  }
  fun rhythm(n: Int): String = when (n) { 1 -> dit("toutes les minutes", "every minute", "cada minuto"); 60 -> dit("toutes les heures", "every hour", "cada hora"); else -> dit("toutes les ", "every ", "cada ") + span(n) }

  // ---------------------------------------------------------------- tâches

  /** Coche ou rouvre une tâche. Cocher une tâche répétée crée la suivante. Sans échéance, elle garde son rythme et revient seule : voir comeBack. */
  fun toggleTask(s: Etat, id: String, today: String, now: Instant, newId: () -> String = { UUID.randomUUID().toString() }): List<JSONObject> {
    val t = s.row("tasks", id) ?: return emptyList()
    if (t.optBoolean("done")) return listOf(op("tasks", id, mapOf("done" to false, "done_at" to null)))
    if (t.text("repeat") != null && t.text("due") == null) return listOf(op("tasks", id, mapOf("done" to true, "done_at" to stamp(now))))
    val ops = mutableListOf(op("tasks", id, mapOf("done" to true, "done_at" to stamp(now), "repeat" to null, "repeat_day" to null)))
    val rhythm = t.text("repeat") ?: return ops
    val base = t.getString("due"); val kept = whole(t, "repeat_day"); val rule = Rythme.read(rhythm)
    // La dernière fois : il n'y a pas de suivante.
    val due = if (rule == null) base else rule.next(base, today, kept) ?: return ops; val next = newId()
    val copy = JSONObject(t.toString()).apply { listOf("id", "created_at", "updated_at").forEach(::remove) }
    val reminder = t.text("reminder")?.let { LocalDate.parse(it.take(10)).plusDays(ChronoUnit.DAYS.between(LocalDate.parse(base.take(10)), LocalDate.parse(due))).toString() + it.drop(10) }
    copy.put("done", false).put("done_at", JSONObject.NULL).put("my_day", JSONObject.NULL).put("due", due).put("reminder", reminder ?: JSONObject.NULL)
      .put("repeat", rule?.copy(planned = null, left = rule.left?.minus(1))?.write() ?: rhythm).put("repeat_day", kept ?: LocalDate.parse((rule?.planned ?: base).take(10)).dayOfMonth)
    Horaire.followed(t, due).forEach { (k, v) -> copy.put(k, v ?: JSONObject.NULL) }
    ops += JSONObject().put("table", "tasks").put("id", next).put("set", copy)
    for (e in steps(s, id)) ops += op("steps", newId(), mapOf("task_id" to next, "text" to e.optString("text"), "done" to false, "categories" to e.optString("categories"), "position" to e.get("position")))
    // Le pense-bête et les fichiers joints suivent la tâche à refaire.
    for (p in s.all("pins")) if (p.optString("kind") == "task" && p.text("ref") == id) ops += op("pins", p.getString("id"), mapOf("ref" to next))
    for (f in sorted(s.all("files"))) if (f.optString("kind") == "attachment" && f.text("task_id") == id) ops += op("files", f.getString("id"), mapOf("task_id" to next))
    val every = every(s, id)
    if (every > 0) ops += op("alarms", next, mapOf("every" to every, "next" to null))
    return ops
  }
  /** Le premier jour où une tâche répétée sans échéance, terminée, revient à faire. */
  private fun back(t: JSONObject): String? {
    val rhythm = t.text("repeat"); val at = t.text("done_at"); if (!t.optBoolean("done") || rhythm == null || t.text("due") != null || at == null) return null
    val done = runCatching { Instant.parse(at).atZone(ZoneId.systemDefault()).toLocalDate().toString() }.getOrNull() ?: return null
    return returnDay(done, rhythm).takeIf { it > done }
  }
  /** Tâches dont le jour est revenu : elles sont de nouveau à faire, avec leurs étapes. Le même calcul sur deux appareils donne le même résultat. */
  fun comeBack(s: Etat, today: String): List<JSONObject> = s.all("tasks").flatMap { t ->
    var day = back(t); if (day == null || day > today) return@flatMap emptyList()
    // Le téléphone est resté éteint plusieurs passages : le rappel suit le dernier.
    while (true) { val next = returnDay(day!!, t.text("repeat")!!); if (next > today) break; day = next }
    val id = t.getString("id"); val set = mutableMapOf<String, Any?>("done" to false, "done_at" to null, "my_day" to null); t.text("reminder")?.let { set["reminder"] = day + it.drop(10) }
    listOf(op("tasks", id, set)) + steps(s, id).filter { it.optBoolean("done") }.map { op("steps", it.getString("id"), mapOf("done" to false)) }
  }
  /** Une tâche répétée a toujours une date : celles d'avant la 0.4.6.1 qui n'en avaient pas reçoivent la prochaine de leur rythme. */
  fun dated(s: Etat, today: String): List<JSONObject> = s.all("tasks").filter { !it.optBoolean("done") && it.text("due") == null }.mapNotNull { t ->
    val x = Rythme.read(t.text("repeat")) ?: return@mapNotNull null; val d = LocalDate.parse(today)
    // Sans date, « chaque mois » revenait le 1er, et « chaque année » le 1er janvier.
    val from = if (x.unit == "an" && !x.after && d.dayOfYear != 1) LocalDate.of(d.year + 1, 1, 1) else d; val day = if (x.unit == "mois" && x.nth == null) whole(t, "repeat_day") ?: 1 else null
    val due = x.first(from, day); op("tasks", t.getString("id"), mapOf("repeat" to x.copy(planned = null).write(), "repeat_day" to if (x.unit == "mois" || x.unit == "an") day ?: due.dayOfMonth else null, "due" to due.toString()) + Horaire.followed(t, due.toString()))
  }
  private fun whole(t: JSONObject, key: String): Int? = if (t.isNull(key)) null else t.getDouble(key).toInt()
  /** Tâches de « Ma journée », dans l'ordre de l'écran : à faire, importantes d'abord si la personne le veut, puis terminées. */
  fun myDay(s: Etat, today: String): List<JSONObject> {
    val mine = sorted(s.all("tasks")).filter { it.text("my_day") == today }; val (done, open) = mine.partition { it.optBoolean("done") }
    val first = if (s.setting("starFirst", true)) open.filter { it.optBoolean("star") } + open.filter { !it.optBoolean("star") } else open
    return first + done.sortedByDescending { it.optString("done_at") }
  }

  // ---------------------------------------------------------------- rappels

  fun every(s: Etat, id: String): Int = s.row("alarms", id)?.optDouble("every", 0.0)?.toInt() ?: 0
  /** Quand la notification d'une tâche doit venir : son rappel, puis ses retours tant que personne ne l'arrête. */
  private fun rings(s: Etat, t: JSONObject): String? {
    val r = t.text("reminder"); if (r == null || t.optBoolean("done")) return null
    return if (s.row("reminded", t.getString("id"))?.optString("at") != r) r else s.row("alarms", t.getString("id"))?.text("next")
  }
  fun dueReminders(s: Etat, now: String): List<JSONObject> = s.all("tasks").filter { t -> t.text("reminder").let { it != null && it <= now } && rings(s, t).let { it != null && it <= now } }
  /** La prochaine notification, et si c'est un retour : ceux-là sont parfois très rapprochés. Une tâche terminée qui reviendra avec son rappel compte aussi. */
  fun nextRing(s: Etat): Pair<String, Boolean>? = s.all("tasks").mapNotNull { t -> rings(s, t)?.let { it to (it != t.text("reminder")) } ?: back(t)?.let { day -> t.text("reminder")?.let { day + it.drop(10) to false } } }.minByOrNull { it.first }
  /** Note qu'un rappel vient d'être montré, et prévoit son retour s'il se répète. */
  fun rang(s: Etat, t: JSONObject, now: LocalDateTime): List<JSONObject> {
    val id = t.getString("id"); val a = s.row("alarms", id); val n = every(s, id)
    return listOfNotNull(op("reminded", id, mapOf("at" to t.getString("reminder"))), a?.let { op("alarms", id, mapOf("next" to if (n > 0) inMinutes(n, now) else null)) })
  }
  fun ringAgain(id: String, n: Int, now: LocalDateTime) = op("alarms", id, mapOf("next" to inMinutes(n, now)))
  fun ringStop(s: Etat, id: String): List<JSONObject> = if (s.row("alarms", id)?.text("next") != null) listOf(op("alarms", id, mapOf("next" to null))) else emptyList()

  // ---------------------------------------------------------------- pense-bêtes

  class Line(val id: String, val text: String, val done: Boolean, val step: Boolean)
  class Content(val head: String, val text: String?, val items: List<Line>)
  fun listName(s: Etat, id: String?): String = s.row("lists", id.takeIf { it != DEFAULT_LIST })?.optString("name") ?: dit("Tâches", "Tasks", "Tareas")
  fun pinContent(s: Etat, p: JSONObject): Content {
    val ref = p.text("ref")
    return when (p.optString("kind")) {
      "list" -> {
        val emoji = s.row("lists", ref)?.text("emoji"); val (done, open) = sorted(s.all("tasks")).filter { it.optString("list_id") == ref }.partition { it.optBoolean("done") }
        Content((emoji?.plus(" ") ?: "") + listName(s, ref), null, (open + done).map { Line(it.getString("id"), it.optString("title"), it.optBoolean("done"), false) })
      }
      "task" -> {
        val t = s.row("tasks", ref) ?: return Content(dit("Tâche supprimée", "Task deleted", "Tarea eliminada"), null, emptyList()); val steps = steps(s, t.getString("id"))
        if (steps.isNotEmpty()) Content(t.optString("title"), null, steps.map { Line(it.getString("id"), it.optString("text"), it.optBoolean("done"), true) })
        else Content("", null, listOf(Line(t.getString("id"), t.optString("title"), t.optBoolean("done"), false)))
      }
      "note" -> s.row("notes", ref).let { Content(it?.optString("title") ?: "", it?.optString("body") ?: "", emptyList()) }
      else -> Content(p.optString("title"), p.optString("text"), emptyList())
    }
  }
  /** Le type écrit en haut d'un pense-bête : un texte libre est une note, comme celui d'une note épinglée. */
  fun pinKind(kind: String): String = when (kind) { "list" -> dit("Liste", "List", "Lista"); "task" -> dit("Tâche", "Task", "Tarea"); else -> dit("Notes", "Notes", "Notas") }
  fun pinOn(s: Etat, p: JSONObject): Boolean = s.setting("usePins", true) && (p.optString("kind") != "note" || s.setting("useNotes", true))

  // ---------------------------------------------------------------- enregistrement

  /** Date les modifications et arrête la notification d'une tâche terminée, comme le fait l'écran avant d'enregistrer. */
  fun ready(s: Etat, tables: Map<String, Donnees.Table>, ops: List<JSONObject>, now: Instant): JSONArray {
    val all = ops + ops.filter { it.getString("table") == "tasks" && it.optJSONObject("set")?.optBoolean("done") == true }.flatMap { ringStop(s, it.getString("id")) }
    return JSONArray().apply {
      for (o in all) {
        val set = o.optJSONObject("set"); val cols = tables.getValue(o.getString("table")).columns
        if (set != null) {
          if ("updated_at" in cols && !set.has("updated_at")) set.put("updated_at", stamp(now))
          if ("created_at" in cols && !set.has("created_at") && s.row(o.getString("table"), o.getString("id")) == null) set.put("created_at", stamp(now))
        }
        put(o)
      }
    }
  }
}

/** Couleurs de src/coeur/colors.ts. */
object Couleurs {
  const val INK = 0xFF1E1A36.toInt()
  const val WHITE = 0xFFFFFFFF.toInt()
  private const val BLACK = 0xFF000000.toInt()
  private val ACCENTS = mapOf("jaune" to 0xFFD94A, "orange" to 0xFF9F43, "corail" to 0xFF8A73, "rose" to 0xF78FB8, "framboise" to 0xD6336C, "lilas" to 0xC9B6F5, "violet" to 0x7A5CF0, "bleu" to 0x2F6FDE, "ciel" to 0x7CC4F7, "turquoise" to 0x17A2A2, "vert" to 0x3DAA6D, "ardoise" to 0x66728C)

  fun accent(id: String): Int = (ACCENTS[id] ?: 0xFFD94A) or BLACK
  fun parse(hex: String): Int = if (Regex("#[0-9A-Fa-f]{6}").matches(hex)) hex.drop(1).toInt(16) or BLACK else accent("jaune")
  private fun parts(c: Int) = intArrayOf(c shr 16 and 255, c shr 8 and 255, c and 255)
  fun mix(a: Int, b: Int, t: Double): Int { val x = parts(a); val y = parts(b); return x.indices.fold(255) { n, i -> n shl 8 or Math.round(x[i] + (y[i] - x[i]) * t).toInt().coerceIn(0, 255) } }
  private fun lum(c: Int): Double { val (r, g, b) = parts(c).map { val n = it / 255.0; if (n <= 0.03928) n / 12.92 else Math.pow((n + 0.055) / 1.055, 2.4) }; return r * 0.2126 + g * 0.7152 + b * 0.0722 }
  private fun ratio(a: Int, b: Int): Double { val x = lum(a); val y = lum(b); return (maxOf(x, y) + 0.05) / (minOf(x, y) + 0.05) }
  /** Couleur d'écriture lisible sur un fond donné. */
  fun inkOn(c: Int): Int = if (ratio(c, INK) >= 4.5) INK else if (ratio(c, WHITE) >= 4.5) WHITE else BLACK
  fun hex(c: Int): String = "#%06X".format(c and 0xFFFFFF)
}
