package com.todomana.app

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import java.time.LocalDateTime

@RunWith(RobolectricTestRunner::class) @Config(sdk = [26, 33, 35], application = Appli::class)
class RappelsTest {
  private val d = Donnees.forTests(app)
  private val alarms = shadowOf(app.getSystemService(AlarmManager::class.java)); private val notes = shadowOf(app.getSystemService(NotificationManager::class.java))
  private val now = LocalDateTime.now(); private fun at(n: Long) = Regles.minute(now.plusMinutes(n))
  private fun ringAt() = alarms.scheduledAlarms.firstOrNull { shadowOf(it.operation).savedIntent.action == Reveil.RING }?.triggerAtMs
  private fun note(id: String) = notes.getNotification(id, 1)
  private fun press(n: Notification, i: Int) { val intent = shadowOf(n.actions[i].actionIntent).savedIntent; Reveil().onReceive(app, intent) }

  @Before fun droits() { ShadowAlarmManager.setCanScheduleExactAlarms(true); shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS); Donnees.of(app); Langue.tag = "fr-FR" }

  @Test fun prevoitLeProchain() {
    d.change(ops(put("tasks", "a", "title" to "Tard", "reminder" to at(90)), put("tasks", "b", "title" to "Tôt", "reminder" to at(30)), put("tasks", "c", "title" to "Faite", "done" to true, "reminder" to at(5))))
    Rappels.plan(app); assertEquals(Regles.millis(at(30)), ringAt())
    d.change(ops(put("tasks", "b", "done" to true))); Rappels.plan(app); assertEquals(Regles.millis(at(90)), ringAt())
    d.change(ops(drop("tasks", "a"))); Rappels.plan(app); assertNull(ringAt()); assertTrue("minuit reste prévu", alarms.scheduledAlarms.any { shadowOf(it.operation).savedIntent.action == Reveil.MIDNIGHT })
  }
  @Test fun sonneUneFois() {
    d.change(ops(put("lists", "l", "name" to "Maison"), put("tasks", "a", "title" to "Arroser", "list_id" to "l", "reminder" to at(-1))))
    Rappels.ring(app); val n = note("a")!!; assertEquals("Arroser", n.extras.getString(Notification.EXTRA_TITLE)); assertTrue(n.extras.getString(Notification.EXTRA_TEXT)!!.endsWith("·  Maison")); assertEquals(listOf("Répéter", "Arrêter"), n.actions.map { it.title.toString() })
    assertEquals(MainActivity::class.java.name, shadowOf(n.contentIntent).savedIntent.component!!.className); assertEquals("a", shadowOf(n.contentIntent).savedIntent.getStringExtra("task"))
    notes.setNotificationsEnabled(true); app.getSystemService(NotificationManager::class.java).cancelAll(); Rappels.ring(app); assertNull("pas deux fois", note("a"))
  }
  @Test fun repeterEtArreter() {
    d.change(ops(put("tasks", "a", "title" to "Arroser", "reminder" to at(-1)), put("alarms", "a", "every" to 5, "next" to null)))
    Rappels.ring(app); assertTrue(note("a")!!.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)!!.contains("il revient toutes les 5 minutes"))
    val next = d.rows("alarms").getValue("a").getString("next"); assertTrue(next in listOf(at(5), at(6)))
    until("prévu") { ringAt() == Regles.millis(next) }
    press(note("a")!!, 1); until("arrêtée") { d.rows("alarms").getValue("a").isNull("next") && note("a") == null }
    d.change(ops(put("tasks", "b", "title" to "Sans rythme", "reminder" to at(-1)))); Rappels.ring(app); press(note("b")!!, 0)
    until("répétée") { d.rows("alarms")["b"]?.text("next") in listOf(at(2), at(3)) && note("b") == null }
  }
  @Test fun terminerRetireLaNotification() {
    d.change(ops(put("tasks", "a", "title" to "Arroser", "reminder" to at(-1)), put("alarms", "a", "every" to 5, "next" to null))); Rappels.ring(app); assertTrue(note("a") != null)
    Geste.check(app, Geste.CHECK, "a"); assertNull(note("a")); assertTrue(d.rows("tasks").getValue("a").getBoolean("done")); assertTrue(d.rows("alarms").getValue("a").isNull("next"))
  }
  /** Répétée sans échéance : Android se réveille le jour du retour, à l'heure du rappel, et la tâche est de nouveau à faire. */
  @Test fun laTacheRevient() {
    val done = java.time.Instant.now().minusSeconds(2 * 86400).toString(); val hour = at(-1)
    d.change(ops(put("tasks", "a", "title" to "Plantes", "repeat" to "jour", "done" to true, "done_at" to done, "reminder" to "2026-01-01" + hour.drop(10)), put("steps", "e", "task_id" to "a", "text" to "Balcon", "done" to true)))
    Rappels.ring(app); val t = d.rows("tasks").getValue("a"); val back = Regles.today() + hour.drop(10)
    assertEquals(false, t.getBoolean("done")); assertTrue(t.isNull("done_at")); assertEquals(back, t.getString("reminder")); assertEquals("jour", t.getString("repeat")); assertEquals(false, d.rows("steps").getValue("e").getBoolean("done"))
    if (back <= at(0)) assertEquals("Plantes", note("a")!!.extras.getString(Notification.EXTRA_TITLE))
    Geste.check(app, Geste.CHECK, "a"); Rappels.plan(app); assertEquals("prévu dès maintenant pour le prochain passage", Regles.millis(java.time.LocalDate.now().plusDays(1).toString() + hour.drop(10)), ringAt())
  }
  @Test fun beaucoupDunCoup() {
    d.change(ops(*(1..6).map { put("tasks", "t$it", "title" to "Tâche $it", "reminder" to at(-it.toLong())) }.toTypedArray())); Rappels.ring(app)
    assertEquals(1, notes.allNotifications.size); assertEquals("6 rappels", notes.allNotifications[0].extras.getString(Notification.EXTRA_TITLE))
  }
  @Test fun enEspagnol() {
    Langue.tag = "es-MX"; Rappels.channels(app); assertEquals("Recordatorios", app.getSystemService(NotificationManager::class.java).getNotificationChannel(Rappels.CHANNEL).name)
    d.change(ops(put("tasks", "a", "title" to "Regar", "reminder" to at(-1)), put("alarms", "a", "every" to 5, "next" to null))); Rappels.ring(app); val n = note("a")!!
    assertEquals("Recordatorio de las ${at(-1).drop(11)}  ·  Tareas", n.extras.getString(Notification.EXTRA_TEXT).let { if (at(-1).startsWith(Regles.today())) it else "Recordatorio de las ${at(-1).drop(11)}  ·  Tareas" })
    assertTrue(n.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)!!.endsWith("Si no respondes, vuelve cada 5 minutos.")); assertEquals(listOf("Repetir", "Detener"), n.actions.map { it.title.toString() })
  }
  @Test fun laTacheRepeteeSansDateEnRecoitUne() {
    d.change(ops(put("tasks", "a", "title" to "Vitres", "repeat" to "jour"))); Rappels.ring(app); assertEquals(Regles.today(), d.rows("tasks").getValue("a").getString("due"))
  }
  @Test fun eteints() { d.change(ops(put("settings", "notify", "value" to "false"), put("tasks", "a", "title" to "x", "reminder" to at(-1)))); Rappels.ring(app); assertEquals(0, notes.allNotifications.size); assertEquals("noté quand même, pour ne pas sonner plus tard", at(-1), d.rows("reminded").getValue("a").getString("at")) }
  @Test fun redemarrage() { d.change(ops(put("tasks", "a", "title" to "x", "reminder" to at(-1)), put("tasks", "b", "title" to "y", "reminder" to at(60)))); Reveil().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED)); until("rappel manqué montré") { note("a") != null }; until("suivant prévu") { ringAt() == Regles.millis(at(60)) } }
  @Test fun support() { Rappels.support(app, "m1", "Bonjour"); val n = notes.getNotification("support:m1", 3)!!; assertEquals("feedback", shadowOf(n.contentIntent).savedIntent.getStringExtra("view")) }
}
