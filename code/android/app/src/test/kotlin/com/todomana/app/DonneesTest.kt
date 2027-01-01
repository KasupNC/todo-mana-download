package com.todomana.app

import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class) @Config(sdk = [26, 35], application = android.app.Application::class)
class DonneesTest {
  private val d = Donnees.forTests(app)

  @Test fun ecrireLireEffacer() {
    d.write(ops(put("tasks", "a", "title" to "Pain", "done" to true, "position" to 2.5, "due" to "2026-12-26")), true)
    val t = d.rows("tasks").getValue("a")
    assertEquals("Pain", t.getString("title")); assertTrue(t.getBoolean("done")); assertEquals(2.5, t.getDouble("position"), 0.0); assertEquals("", t.getString("note")); assertTrue(t.isNull("reminder")); assertTrue(t.isNull("repeat_day"))
    d.write(ops(put("tasks", "a", "title" to "Lait"), put("tasks", "a")), true); assertEquals("Lait", d.rows("tasks").getValue("a").getString("title")); assertTrue(d.rows("tasks").getValue("a").getBoolean("done"))
    d.write(ops(drop("tasks", "a")), true); assertTrue(d.rows("tasks").isEmpty())
    d.write(ops(put("list_groups", "g")), true); assertEquals("une ligne sans rien dedans existe quand même", 1, d.rows("list_groups").size)
  }
  @Test fun toutOuRien() {
    assertThrows(IllegalArgumentException::class.java) { d.write(ops(put("tasks", "a", "title" to "Pain"), put("tasks", "b", "inconnue" to 1)), true) }
    assertThrows(IllegalArgumentException::class.java) { d.write(ops(put("tasks", "a", "title" to "Pain"), put("sqlite_master", "b", "sql" to "")), true) }
    assertTrue(d.rows("tasks").isEmpty())
  }
  @Test fun chacunEntendLesAutres() {
    val heard = mutableListOf<String>(); val me = Any(); val other = Any()
    d.listen(me) { o, _ -> heard += "moi ${o.length()}" }; d.listen(other) { o, r -> heard += "autre ${o.length()} $r" }
    d.change(ops(put("tasks", "a", "title" to "x")), me); d.change(ops(put("tasks", "a", "title" to "y"))); d.change(ops()); d.unlisten(other); d.change(ops(put("tasks", "a", "title" to "z")), me)
    assertEquals(listOf("autre 1 1", "moi 1", "autre 1 2"), heard); assertEquals(3, d.rev)
  }
  @Test fun fileDEnvoi() {
    d.change(ops(put("tasks", "a", "title" to "avant le compte"))); assertEquals(0, d.outbox().second.length())
    d.link("moi"); assertTrue(d.linked)
    d.change(ops(put("tasks", "a", "title" to "après"), put("pin_windows", "p", "shown" to true))); d.change(ops(put("tasks", "a", "title" to "reçu")), null, false)
    val (last, out) = d.outbox(); assertEquals("ni ce qui reste sur l'appareil, ni ce qui vient d'en ligne", 1, out.length()); assertEquals("après", out.getJSONObject(0).getJSONObject("set").getString("title"))
    d.change(ops(put("tasks", "a", "title" to "pendant l'envoi"))); d.outboxDone(last); assertEquals(1, d.outbox().second.length())
    d.merged(ops(put("notes", "n", "title" to "x"))); assertEquals("1", d.get("merged")); assertEquals(1, d.outbox().second.length())
    d.put("device", "d1"); d.put("file:f", "1"); d.unlink(); assertFalse(d.linked); assertEquals("d1", d.get("device")); assertEquals(JSONObject().put("device", "d1").toString(), d.marks().toString()); assertEquals(0, d.outbox().second.length())
  }
  /** Android lit d'ordinaire par une fenêtre de 2 Mo : une liste de milliers de tâches, dans la Corbeille, la dépasse. */
  @Test fun ligneTresLourde() {
    val long = "é".repeat(1_500_000); d.link("moi"); d.change(ops(put("bin", "b", "kind" to "list", "ops" to long), put("notes", "n", "body" to long)))
    assertEquals(long.length, d.rows("bin").getValue("b").getString("ops").length); assertEquals(long.length, d.rows("notes").getValue("n").getString("body").length); assertEquals("la Corbeille ne part pas en ligne", 1, d.outbox().second.length())
  }
  @Test fun effacerNeLaisseRien() {
    d.close(); val file = app.getDatabasePath("todomana.db"); val word = "Rendez-vous chez le dentiste"; fun left() = file.parentFile!!.listFiles()!!.filter { it.name.startsWith("todomana.db") }.any { word in it.readText(Charsets.ISO_8859_1) }
    val b = Donnees::class.java.getDeclaredConstructor(android.content.Context::class.java, String::class.java).apply { isAccessible = true }.newInstance(app, "todomana.db") as Donnees
    b.write(ops(put("tasks", "a", "title" to word), put("notes", "n", "title" to "Gardée")), false); b.write(ops(drop("tasks", "a")), false); assertTrue("le journal garde ce qui est supprimé", left())
    b.purge(); assertFalse(left()); assertEquals("Gardée", b.rows("notes").getValue("n").getString("title")); b.write(ops(put("tasks", "c", "title" to "Ensuite")), false); assertEquals(1, b.rows("tasks").size); b.close()
  }
  @Test fun ancienneBase() {
    d.close(); val file = app.getDatabasePath("todomana.db"); file.parentFile!!.mkdirs(); file.delete()
    SQLiteDatabase.openOrCreateDatabase(file, null).use { it.execSQL("CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT)"); it.execSQL("INSERT INTO tasks VALUES ('a', 'Ancienne')") }
    val make = Donnees::class.java.getDeclaredConstructor(android.content.Context::class.java, String::class.java).apply { isAccessible = true }
    val old = make.newInstance(app, "todomana.db") as Donnees; assertEquals("Ancienne", old.rows("tasks").getValue("a").getString("title")); old.write(ops(put("tasks", "a", "star" to true)), false); old.close()
    val again = make.newInstance(app, "todomana.db") as Donnees; assertTrue(again.rows("tasks").getValue("a").getBoolean("star")); again.close()
    file.writeBytes(ByteArray(8192) { 7 }); val e = runCatching { make.newInstance(app, "todomana.db") }.exceptionOrNull(); assertTrue("une base abîmée n'est pas effacée", e != null && file.length() == 8192L)
  }
}
