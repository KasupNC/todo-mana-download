package com.todomana.app

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/** Rappels : Android réveille Todo Mana à l'heure du prochain, même fermé. Les règles sont celles de Windows. */
object Rappels {
  const val CHANNEL = "rappels"; const val SUPPORT = "support"; private const val NEWS = "maj"
  private const val ONE = 1; private const val MANY = 2; private const val ANSWER = 3; private const val UPDATED = 4
  private const val ALL = "todomana:tous"

  fun channels(context: Context) {
    val m = context.getSystemService(NotificationManager::class.java)
    m.createNotificationChannel(NotificationChannel(CHANNEL, dit("Rappels", "Reminders", "Recordatorios"), NotificationManager.IMPORTANCE_HIGH).apply { description = dit("Les rappels de vos tâches, à l’heure choisie.", "Your task reminders, at the time you chose.", "Los recordatorios de tus tareas, a la hora elegida."); enableVibration(true) })
    m.createNotificationChannel(NotificationChannel(SUPPORT, dit("Réponses du support", "Support replies", "Respuestas del soporte"), NotificationManager.IMPORTANCE_DEFAULT).apply { description = dit("Quand le support technique vous répond.", "When technical support replies to you.", "Cuando el soporte técnico te responde.") })
    m.createNotificationChannel(NotificationChannel(NEWS, dit("Mises à jour", "Updates", "Actualizaciones"), NotificationManager.IMPORTANCE_DEFAULT).apply { description = dit("Quand une nouvelle version vient d’être installée.", "When a new version has just been installed.", "Cuando se acaba de instalar una nueva versión.") })
  }
  /** Todo Mana s'est fermé pour se mettre à jour : cette notification le rouvre, sur les nouveautés. */
  fun updated(context: Context) { if (allowed(context)) post(context, "maj", UPDATED, base(context, NEWS).setContentTitle(dit("Todo Mana est à jour", "Todo Mana is up to date", "Todo Mana está al día")).setContentText(dit("Version ${BuildConfig.VERSION_NAME}. Touchez pour l’ouvrir.", "Version ${BuildConfig.VERSION_NAME}. Tap to open it.", "Versión ${BuildConfig.VERSION_NAME}. Toca para abrirla.")).setContentIntent(open(context, 4) { putExtra(Ecran.VIEW, "versions") })) }
  fun allowed(context: Context): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled() && (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

  // ---------------------------------------------------------------- horloge

  private fun wake(context: Context, action: String) = PendingIntent.getBroadcast(context, 0, Intent(context, Reveil::class.java).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  /** Demande le réveil pour la prochaine notification, et celui de minuit, quand « Ma journée » se vide. */
  fun plan(context: Context) {
    val alarms = context.getSystemService(AlarmManager::class.java); val ring = wake(context, Reveil.RING)
    val next = Regles.nextRing(Donnees.of(context).state("tasks", "reminded", "alarms"))
    alarms.cancel(ring)
    if (next != null) {
      val (minute, back) = next; val at = maxOf(Regles.millis(minute), System.currentTimeMillis() + 500)
      val exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()
      when {
        !exact -> alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
        // Téléphone en veille, Android n'accorde qu'un réveil toutes les neuf minutes environ. Seule l'horloge du réveil passe toujours : on la garde pour les retours rapprochés.
        back && at - System.currentTimeMillis() < 10 * 60_000 -> alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, open(context, 0)), ring)
        else -> alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring)
      }
    }
    alarms.set(AlarmManager.RTC, LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 1000, wake(context, Reveil.MIDNIGHT))
  }

  // ---------------------------------------------------------------- notifications

  /** Rouvre les tâches dont le jour est revenu, montre les rappels arrivés, puis prévoit le suivant. */
  fun ring(context: Context) {
    Donnees.of(context).state().let { Suites.commit(context, it, Regles.comeBack(it, Regles.today())) }
    Donnees.of(context).state("tasks").let { Suites.commit(context, it, Regles.dated(it, Regles.today())) }
    val s = Donnees.of(context).state(); val now = LocalDateTime.now(); val due = Regles.dueReminders(s, Regles.minute(now))
    if (due.isNotEmpty()) {
      Suites.commit(context, s, due.flatMap { Regles.rang(s, it, now) })
      if (s.setting("notify", true) && allowed(context)) { if (due.size > 4) many(context, due) else due.forEach { show(context, s, it) } }
    }
    plan(context)
  }
  private fun base(context: Context, channel: String = CHANNEL) = NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.signe).setColor(0xFF7A5CF0.toInt()).setAutoCancel(true)
  @Suppress("MissingPermission") private fun post(context: Context, tag: String, kind: Int, n: NotificationCompat.Builder) { runCatching { NotificationManagerCompat.from(context).notify(tag, kind, n.build()) } }

  private fun show(context: Context, s: Etat, t: JSONObject) {
    val id = t.getString("id"); val r = t.getString("reminder"); val today = Regles.today(); val every = Regles.every(s, id)
    val at = Langue.clock(r.drop(11)); val day = Langue.low(Regles.dayLabel(r, today)); val pace = Regles.rhythm(every)
    val text = (if (r.startsWith(today)) dit("Rappel de $at", "Reminder for $at", "Recordatorio de las $at") else dit("Rappel prévu $day à $at", "Reminder set for $day at $at", "Recordatorio previsto: $day a las $at")) + "  ·  " + Regles.listName(s, t.optString("list_id"))
    val more = if (every > 0) text + "\n" + dit("Sans réponse, il revient $pace.", "If you don’t answer, it comes back $pace.", "Si no respondes, vuelve $pace.") else text
    post(context, id, ONE, base(context).setContentTitle(t.optString("title")).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(more))
      .setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setContentIntent(open(context, 1) { putExtra(MainActivity.TASK, id).setData(Uri.fromParts("tache", id, null)) })
      .addAction(0, dit("Répéter", "Repeat", "Repetir"), answer(context, Reveil.AGAIN, id)).addAction(0, dit("Arrêter", "Stop", "Detener"), answer(context, Reveil.STOP, id)))
  }
  private fun many(context: Context, due: List<JSONObject>) = post(context, ALL, MANY, base(context).setContentTitle(dit("${due.size} rappels", "${due.size} reminders", "${due.size} recordatorios")).setContentText(due.take(3).joinToString(", ") { it.optString("title") } + "…")
    .setCategory(NotificationCompat.CATEGORY_REMINDER).setPriority(NotificationCompat.PRIORITY_HIGH).setContentIntent(open(context, 2) { putExtra(MainActivity.VIEW, "all") }))
  /** Le support a répondu pendant que l'écran était ailleurs. */
  fun support(context: Context, talk: String, text: String) { if (allowed(context)) post(context, "support:$talk", ANSWER, base(context, SUPPORT).setContentTitle(dit("Le support vous a répondu", "Support has replied to you", "El soporte te ha respondido")).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setContentIntent(open(context, 3) { putExtra(MainActivity.VIEW, "feedback").putExtra(MainActivity.TASK, talk).setData(Uri.fromParts("support", talk, null)) })) }

  fun open(context: Context, code: Int, more: Intent.() -> Unit = {}): PendingIntent = PendingIntent.getActivity(context, code, Intent(context, MainActivity::class.java).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK).apply(more), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  private fun answer(context: Context, action: String, id: String) = PendingIntent.getBroadcast(context, 0, Intent(context, Reveil::class.java).setAction(action).setData(Uri.fromParts("tache", id, null)), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  /** « Répéter » : au rythme de la tâche, ou dans deux minutes. « Arrêter » : plus rien jusqu'au prochain rappel. */
  fun reply(context: Context, id: String, again: Boolean) {
    val s = Donnees.of(context).state("tasks", "alarms", "reminded")
    NotificationManagerCompat.from(context).cancel(id, ONE)
    if (s.row("tasks", id) == null) return
    Suites.commit(context, s, if (again) listOf(Regles.ringAgain(id, Regles.every(s, id).let { if (it > 0) it else Regles.AGAIN }, LocalDateTime.now())) else Regles.ringStop(s, id))
    plan(context)
  }
  /** Retire la notification d'une tâche supprimée, terminée, changée ou arrêtée. */
  fun hush(context: Context, ops: List<JSONObject>) {
    for (o in ops) {
      val set = o.optJSONObject("set"); val table = o.getString("table")
      if (if (table == "tasks") set == null || set.optBoolean("done") || set.has("reminder") else table == "alarms" && set != null && set.has("next") && set.isNull("next") && !set.has("every") && !ringing(ops, o)) NotificationManagerCompat.from(context).cancel(o.getString("id"), ONE)
    }
  }
  /** Un rappel sans répétition remet aussi « next » à vide, au moment même où il s'affiche. */
  private fun ringing(ops: List<JSONObject>, alarm: JSONObject) = ops.any { it.getString("table") == "reminded" && it.getString("id") == alarm.getString("id") }
}

/** Réveils demandés à Android, réponses aux notifications, et retour du téléphone après un redémarrage ou un changement d'heure. */
class Reveil : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val done = goAsync(); val app = context.applicationContext; val id = intent.data?.schemeSpecificPart.orEmpty()
    Suites.later {
      try {
        when (intent.action) {
          AGAIN -> Rappels.reply(app, id, true)
          STOP -> Rappels.reply(app, id, false)
          else -> { if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) MiseAJour.done(app); Rappels.ring(app); if (intent.action != RING) Widgets.draw(app) }
        }
      } finally { done.finish() }
    }
  }
  companion object { const val RING = "com.todomana.app.RAPPEL"; const val MIDNIGHT = "com.todomana.app.MINUIT"; const val AGAIN = "com.todomana.app.REPETER"; const val STOP = "com.todomana.app.ARRETER" }
}
