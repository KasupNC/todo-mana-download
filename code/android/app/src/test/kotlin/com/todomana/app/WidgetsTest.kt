package com.todomana.app

import android.appwidget.AppWidgetHostView
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.view.View
import android.view.ViewGroup
import android.widget.ListView
import android.widget.TextView
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class) @Config(sdk = [33, 35], application = Appli::class)
class WidgetsTest {
  private val d = Donnees.forTests(app); private val m = shadowOf(AppWidgetManager.getInstance(app))
  @Before fun depart() {
    app.getSharedPreferences("widgets", 0).edit().clear().commit(); Langue.tag = "fr-FR"
    d.change(ops(put("lists", "l", "name" to "Courses", "emoji" to "🛒"), put("tasks", "a", "title" to "Pain", "list_id" to "l", "position" to 1, "my_day" to Regles.today()), put("tasks", "b", "title" to "Riz", "list_id" to "l", "position" to 2, "done" to true),
      put("pins", "p", "kind" to "list", "ref" to "l", "color" to "#93DDBB"), put("pins", "q", "kind" to "text", "title" to "Clés", "text" to "Sous le pot", "color" to "#2F6FDE"), put("notes", "n", "title" to "Curry", "body" to "")))
  }
  private fun show(v: android.widget.RemoteViews): View = v.apply(app, AppWidgetHostView(app)).also { it.measure(View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(900, View.MeasureSpec.EXACTLY)); it.layout(0, 0, 600, 900) }
  private fun texts(v: View): List<String> = if (v.visibility != View.VISIBLE) emptyList() else if (v is TextView) listOf("${v.text}") else if (v is ListView) (0 until v.adapter.count).flatMap { texts(v.adapter.getView(it, null, v)) } else if (v is ViewGroup) (0 until v.childCount).flatMap { texts(v.getChildAt(it)) } else emptyList()
  private fun shown(pin: String) = d.rows("pin_windows")[pin]?.optBoolean("shown") ?: false

  @Test fun uneListe() {
    val id = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); Widgets.attach(app, id, "p")
    assertEquals(listOf("🛒 Courses", "Pain", "Riz"), texts(show(Widgets.pin(app, d.state(), id)))); assertTrue(shown("p")); assertFalse(shown("q"))
    d.change(ops(put("settings", "pinHead", "value" to "\"type\""))); assertEquals("Liste", texts(show(Widgets.pin(app, d.state(), id)))[0])
    d.change(ops(put("settings", "pinHead", "value" to "\"rien\""))); assertEquals(listOf("Pain", "Riz"), texts(show(Widgets.pin(app, d.state(), id))))
    d.change(ops(put("settings", "usePins", "value" to "false"))); assertEquals(listOf("Les pense-bêtes sont éteints dans Paramètres."), texts(show(Widgets.pin(app, d.state(), id))))
  }
  @Test fun unTexte() {
    val id = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); Widgets.attach(app, id, "q"); assertEquals(listOf("Clés", "Sous le pot"), texts(show(Widgets.pin(app, d.state(), id))))
    d.change(ops(put("pins", "q", "text" to "", "title" to ""))); assertEquals(listOf("Touchez pour écrire."), texts(show(Widgets.pin(app, d.state(), id))))
    d.change(ops(drop("pins", "q"))); assertTrue(texts(show(Widgets.pin(app, d.state(), id)))[0].startsWith("Ce pense-bête a été supprimé")); assertEquals(listOf(id), Widgets.leaving(app))
  }
  @Test fun maJournee() {
    val id = m.createWidget(Journee::class.java, R.layout.widget_journee); assertEquals(listOf("Ma journée", "Pain"), texts(show(Widgets.day(app, d.state(), id))))
    d.change(ops(put("tasks", "a", "my_day" to "2020-01-01"))); assertEquals(2, texts(show(Widgets.day(app, d.state(), id))).size)
    d.change(ops(put("settings", "theme", "value" to "\"sombre\""), put("settings", "accent", "value" to "\"bleu\""))); show(Widgets.day(app, d.state(), id))
  }
  @Test fun enAnglais() {
    Langue.tag = "en-GB"; val id = m.createWidget(Journee::class.java, R.layout.widget_journee); assertEquals(listOf("My Day", "Pain"), texts(show(Widgets.day(app, d.state(), id))))
    d.change(ops(put("tasks", "a", "my_day" to null))); assertEquals("Nothing planned yet. Tap to open My Day.", texts(show(Widgets.day(app, d.state(), id)))[1])
  }
  @Test fun cocherDepuisUnWidget() {
    val heard = mutableListOf<Int>(); d.listen(this) { o, _ -> heard += o.length() }
    Geste().onReceive(app, Intent().putExtra(Geste.WHAT, Geste.CHECK).putExtra(Geste.ID, "a")); until("cochée") { d.rows("tasks").getValue("a").getBoolean("done") }; until("l'écran le sait") { heard == listOf(1) }
    Geste.check(app, Geste.CHECK, "a"); assertFalse(d.rows("tasks").getValue("a").getBoolean("done"))
    d.change(ops(put("steps", "e", "task_id" to "a", "text" to "x"))); Geste.check(app, Geste.STEP, "e"); assertTrue(d.rows("steps").getValue("e").getBoolean("done"))
    Geste.check(app, Geste.CHECK, "disparue")
  }
  @Test fun laSuivanteDUneTacheEnRetardNeSonnePas() {
    val before = java.time.LocalDate.now().minusDays(1).toString(); val today = Regles.today()
    d.change(ops(put("tasks", "r", "title" to "Arroser", "due" to before, "reminder" to "${before}T00:00", "repeat" to "jour")))
    Geste.check(app, Geste.CHECK, "r"); val next = d.rows("tasks").values.single { it.getString("title") == "Arroser" && !it.getBoolean("done") }
    assertEquals(listOf(today, "${today}T00:00"), listOf(next.getString("due"), next.getString("reminder"))); assertEquals("${today}T00:00", d.rows("reminded").getValue(next.getString("id")).getString("at"))
  }
  @Test fun retirerUnWidget() {
    val id = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); Widgets.attach(app, id, "p"); assertTrue(shown("p")); Widgets.detach(app, intArrayOf(id)); assertFalse(shown("p")); assertNull(Widgets.pinOf(app, id))
  }
  @Test fun retirerDepuisLApplication() {
    val one = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); val two = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); val free = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete)
    Widgets.attach(app, one, "q"); Widgets.attach(app, two, "p"); assertEquals(emptyList<Int>(), Widgets.leaving(app)); Widgets.retire(app, "q")
    assertFalse(shown("q")); assertTrue(shown("p")); assertEquals("Clés", d.rows("pins").getValue("q").getString("title")); assertEquals(listOf(one), Widgets.leaving(app)); assertNull(Widgets.pinOf(app, one))
    assertTrue(texts(show(Widgets.pin(app, d.state(), one)))[0].startsWith("Retiré. Ce pense-bête reste dans Todo Mana.")); assertEquals(listOf("Touchez pour choisir un pense-bête."), texts(show(Widgets.pin(app, d.state(), free))))
    // « Annuler », ou « Poser » avant d'avoir quitté Todo Mana : il reprend sa place, même si Android ne sait pas poser un widget.
    m.setRequestPinAppWidgetSupported(false); assertTrue(Widgets.ask(app, "q")); assertTrue(shown("q")); assertEquals(emptyList<Int>(), Widgets.leaving(app)); assertEquals(listOf("Clés", "Sous le pot"), texts(show(Widgets.pin(app, d.state(), one))))
    Widgets.retire(app, "q"); Widgets.sweep(app); Widgets.detach(app, intArrayOf(one)); assertFalse(Widgets.ask(app, "q")); assertEquals(emptyList<Int>(), Widgets.leaving(app)); assertTrue(shown("p"))
  }
  @Test fun poserDepuisLApplication() {
    m.setRequestPinAppWidgetSupported(true); assertTrue(Widgets.ask(app, "p")); assertTrue(Widgets.ask(app, null))
    val id = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete)
    Geste().onReceive(app, Intent().putExtra(Geste.WHAT, Geste.PLACED).putExtra(Geste.ID, "q").putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)); until("posé") { shown("q") }; assertEquals("q", Widgets.pinOf(app, id))
    m.setRequestPinAppWidgetSupported(false); assertFalse(Widgets.ask(app, "p"))
  }
  @Test fun beaucoupDeTaches() {
    d.change(ops(*(1..200).map { put("tasks", "t$it", "title" to "Tâche $it ${"x".repeat(300)}", "list_id" to "l", "position" to 10 + it) }.toTypedArray())); val id = m.createWidget(PenseBete::class.java, R.layout.widget_pense_bete); Widgets.attach(app, id, "p")
    val size = android.os.Parcel.obtain().run { Widgets.pin(app, d.state(), id).writeToParcel(this, 0); dataSize().also { recycle() } }; assertTrue("un widget trop lourd serait refusé : $size octets", size < 500_000)
  }
}
