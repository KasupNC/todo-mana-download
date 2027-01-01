package com.todomana.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDateTime
import java.time.ZoneId

/** Rejoue les exemples écrits par tests/coeur/android.test.ts : le téléphone décide comme l'écran. */
@RunWith(RobolectricTestRunner::class) @Config(sdk = [35], application = android.app.Application::class)
class RegleTest {
  private val x = JSONObject(javaClass.getResource("/regles.json")!!.readText())
  private val today = x.getString("today"); private val now = LocalDateTime.parse(x.getString("minute")); private val instant = now.atZone(ZoneId.systemDefault()).toInstant()
  private fun rows(o: JSONObject) = LinkedHashMap<String, JSONObject>().apply { for (k in o.keys()) put(k, o.getJSONObject(k)) }
  private fun state(settings: JSONObject? = null): Etat { val s = x.getJSONObject("state"); return Etat(s.keys().asSequence().associateWith { rows(if (it == "settings" && settings != null) settings else s.getJSONObject(it)) }) }
  private fun list(key: String) = x.getJSONArray(key).let { a -> (0 until a.length()).map(a::getJSONArray) }
  private fun each(key: String, f: (String, Any) -> Unit) = x.getJSONObject(key).let { o -> for (k in o.keys()) f(k, o.get(k)) }

  @Test fun cocher() = each("toggle") { id, expected ->
    val ids = mutableListOf<String>()
    val ops = Regles.toggleTask(state(), id, today, instant) { "neuf${ids.size + 1}".also(ids::add) }
    same(id, expected, JSONArray(ops.toString().replace(Regles.stamp(instant), "maintenant")))
  }
  @Test fun rappels() {
    for (a in list("due")) same(a.getString(0), a.get(1), Regles.dueReminders(state(), a.getString(0)).map { it.getString("id") })
    each("rang") { id, expected -> same(id, expected, Regles.rang(state(), state().row("tasks", id)!!, now)) }
    each("stop") { id, expected -> same(id, expected, Regles.ringStop(state(), id)) }
    same("again", x.get("again"), listOf(Regles.ringAgain("r4", 45, now)))
    // Le plus proche est un rappel d'octobre, jamais montré ; une fois montré, c'est le tour des suivants.
    assertEquals("2026-10-30T18:15" to false, Regles.nextRing(state()))
  }
  @Test fun datesDonnees() { for (a in list("dated")) same(a.getString(0), a.get(1), Regles.dated(state(), a.getString(0))) }
  @Test fun rythmes() { for (a in list("rules")) { val x = Rythme.read(a.getString(0)); assertEquals("$a", a.getBoolean(5), x == null); if (x != null) { assertEquals("$a", if (a.isNull(4)) null else a.getString(4), x.next(a.getString(1), a.getString(2), if (a.isNull(3)) null else a.getInt(3))); assertEquals("$a", x, Rythme.read(x.write())) } } }
  @Test fun langues() {
    val all = x.getJSONArray("langues")
    try { for (i in 0 until all.length()) {
      val o = all.getJSONObject(i); Langue.tag = o.getString("langue"); fun rows(k: String) = o.getJSONArray(k).let { a -> (0 until a.length()).map(a::getJSONArray) }
      for (a in rows("day")) { val d = Regles.dayLabel(a.getString(0), today); assertEquals("${Langue.tag} $a", a.getString(1), d); assertEquals(a.getString(2), Langue.low(d)) }
      for (a in rows("rhythm")) assertEquals(Langue.tag, a.getString(1), Regles.rhythm(a.getInt(0))); for (a in rows("clock")) assertEquals(a.getString(1), Langue.clock(a.getString(0)))
      val words = rows("words").associate { it.getString(0) to it.getString(1) }; val s = state()
      assertEquals(words["Aujourd’hui"], Regles.dayLabel(today, today)); assertEquals(words["Demain"], Regles.dayLabel("2026-12-27", today)); assertEquals(words["Hier"], Regles.dayLabel("2026-12-25", today))
      assertEquals(words["Tâches"], Regles.listName(s, "tasks")); assertEquals(words["Tâche supprimée"], Regles.pinContent(s, s.row("pins", "p6")!!).head); assertEquals(listOf(words["Liste"], words["Tâche"], words["Notes"]), listOf("list", "task", "text").map(Regles::pinKind))
    } } finally { Langue.tag = "fr-FR" }
  }
  @Test fun choixDeLaLangue() {
    fun pick(chosen: String?, vararg phone: String) = Langue.pick(chosen, phone.map(java.util.Locale::forLanguageTag))
    assertEquals("fr-FR", pick(null, "fr-CA", "en-GB")); assertEquals("en-GB", pick(null, "en-GB", "fr-FR")); assertEquals("es-MX", pick(null, "de-DE", "es-MX")); assertEquals("en-US", pick(null, "de-DE", "ja-JP")); assertEquals("en-US", pick(null))
    assertEquals("es-ES", pick("es", "fr-FR")); assertEquals("en-AU", pick("en", "fr-FR", "en-AU")); assertEquals("fr-FR", pick("fr", "en-US")); assertEquals("en-GB", pick("de", "en-GB"))
  }
  @Test fun retours() { for (a in list("comeBack")) same(a.getString(0), a.get(1), Regles.comeBack(state(), a.getString(0))) }
  @Test fun dates() {
    for (a in list("returnDay")) assertEquals("$a", a.getString(2), Regles.returnDay(a.getString(0), a.getString(1)))
    for (a in list("nextDue")) assertEquals("$a", a.getString(3), Regles.nextDue(a.getString(0), a.getString(1), today, if (a.isNull(2)) null else a.getInt(2)))
    for (a in list("dayLabel")) assertEquals(a.getString(1), Regles.dayLabel(a.getString(0), today))
    for (a in list("rhythm")) assertEquals(a.getString(1), Regles.rhythm(a.getInt(0)))
  }
  @Test fun penseBetes() {
    val s = state()
    for (a in list("pins")) { val p = s.row("pins", a.getString(0))!!; val c = Regles.pinContent(s, p); same("$a", a, listOf(a.getString(0), c.head, c.text, c.items.map { listOf(it.id, it.text, it.done, if (it.step) "step" else "task") }, Regles.pinKind(p.getString("kind")))) }
    for (a in list("pinOn")) { val o = state(a.getJSONObject(0)); same("$a", a.get(1), o.all("pins").filter { Regles.pinOn(o, it) }.map { it.getString("id") }) }
  }
  @Test fun journee() { val a = x.getJSONArray("day"); for (i in 0 until a.length()) { val o = a.getJSONObject(i); same("$o", o.get("ids"), Regles.myDay(state(o.getJSONObject("settings")), today).map { it.getString("id") }) } }
  @Test fun couleurs() {
    for (a in list("ink")) { val c = Couleurs.parse(a.getString(0)); assertEquals(a.getString(0), a.getString(1), Couleurs.hex(Couleurs.inkOn(c))); assertEquals(a.getString(0), a.getString(2), Couleurs.hex(Couleurs.mix(c, Couleurs.INK, 0.1))) }
    for (a in list("accents")) assertEquals(a.getString(1), Couleurs.hex(Couleurs.accent(a.getString(0))))
  }
  @Test fun enregistrement() {
    val out = Regles.ready(state(), Donnees.forTests(app).tables, listOf(put("tasks", "t1", "title" to "x"), put("pins", "nouveau", "title" to "x"), put("alarms", "r4", "next" to null)), instant)
    same("stamp", x.get("stamp"), JSONArray(out.toString().replace(Regles.stamp(instant), "maintenant")))
    val done = Regles.ready(state(), Donnees.forTests(app).tables, listOf(put("tasks", "r4", "done" to true)), instant)
    assertEquals("terminer une tâche arrête sa notification", "alarms", done.getJSONObject(1).getString("table"))
  }
}
