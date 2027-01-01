package com.todomana.app

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import androidx.core.widget.RemoteViewsCompat
import org.json.JSONObject
import java.time.Instant

/** Widgets de l'écran d'accueil : un pense-bête chacun, ou « Ma journée ». Ils se redessinent à chaque modification. */
object Widgets {
  /** Au-delà, un widget pèserait trop lourd pour Android : la suite est dans l'application. */
  private const val ROWS = 60
  private const val TEXT = 4000
  private fun prefs(context: Context) = context.getSharedPreferences("widgets", Context.MODE_PRIVATE)
  private fun ids(context: Context, kind: Class<*>) = AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, kind))

  /** Devant le pense-bête d'un widget que la personne a retiré dans Todo Mana, tant qu'Android ne l'a pas encore enlevé. */
  private const val GONE = "retire:"
  /** Le pense-bête que montre un widget. */
  fun pinOf(context: Context, widget: Int): String? = prefs(context).getString("$widget", null)?.takeUnless { it.startsWith(GONE) }
  private fun swap(context: Context, from: String, to: String): List<Int> {
    val found = ids(context, PenseBete::class.java).filter { prefs(context).getString("$it", null) == from }; if (found.isEmpty()) return found
    prefs(context).edit().apply { found.forEach { putString("$it", to) } }.commit(); settle(context); draw(context); return found
  }
  /** « Retirer » : l'écran d'accueil ne montre plus le pense-bête, qui reste dans Todo Mana. Le widget part vraiment avec « sweep ». */
  fun retire(context: Context, pin: String) { swap(context, pin, GONE + pin) }
  /** Enlève de l'écran d'accueil les widgets retirés, et ceux dont le pense-bête a été supprimé. Android accepte qu'une application supprime les widgets qu'elle fournit (AppWidgetServiceImpl, canAccessAppWidget), et prévient l'écran d'accueil depuis Android 11. Là où l'écran d'accueil n'en tient pas compte, le cadre garde son dernier texte, qui explique comment l'enlever : d'où l'attente du retour à l'écran d'accueil, qui reçoit d'abord ce texte. */
  fun sweep(context: Context) { val out = leaving(context); if (out.isNotEmpty()) AppWidgetHost(context, 1).let { host -> out.forEach(host::deleteAppWidgetId) } }
  fun leaving(context: Context): List<Int> {
    val all = prefs(context).all; val live = ids(context, PenseBete::class.java).filter { "$it" in all }; if (live.isEmpty()) return live
    val pins = Donnees.of(context).state("pins").all("pins").map { it.getString("id") }.toSet(); return live.filter { all["$it"] !in pins }
  }
  /** Attache un widget à un pense-bête, puis retient qu'il est posé. */
  fun attach(context: Context, widget: Int, pin: String) { prefs(context).edit().putString("$widget", pin).commit(); settle(context); draw(context) }
  fun detach(context: Context, widgets: IntArray) { prefs(context).edit().apply { widgets.forEach { remove("$it") } }.commit(); settle(context) }
  /** Met « posé » en accord avec les widgets vraiment présents : Android ne prévient pas toujours, par exemple si l'écran d'accueil a été changé. */
  fun settle(context: Context) {
    val live = ids(context, PenseBete::class.java).toSet(); val known = prefs(context).all.keys.mapNotNull { it.toIntOrNull() }
    if (known.any { it !in live }) prefs(context).edit().apply { known.filter { it !in live }.forEach { remove("$it") } }.commit()
    val placed = live.mapNotNull { pinOf(context, it) }.toSet(); val s = Donnees.of(context).state("pins", "pin_windows")
    Suites.commit(context, s, s.all("pins").map { it.getString("id") }.mapNotNull { id -> val on = id in placed; if ((s.row("pin_windows", id)?.optBoolean("shown") ?: false) != on) Regles.op("pin_windows", id, mapOf("shown" to on)) else null })
  }

  // ---------------------------------------------------------------- dessin

  fun draw(context: Context) {
    val pins = ids(context, PenseBete::class.java); val days = ids(context, Journee::class.java)
    if (pins.isEmpty() && days.isEmpty()) return
    val s = Donnees.of(context).state("tasks", "steps", "lists", "notes", "pins", "settings"); val m = AppWidgetManager.getInstance(context)
    for (id in pins) runCatching { m.updateAppWidget(id, pin(context, s, id)) }.onFailure { android.util.Log.e("TodoMana", "Widget $id", it) }
    for (id in days) runCatching { m.updateAppWidget(id, day(context, s, id)) }.onFailure { android.util.Log.e("TodoMana", "Widget $id", it) }
  }

  fun pin(context: Context, s: Etat, widget: Int): RemoteViews {
    val v = RemoteViews(context.packageName, R.layout.widget_pense_bete); val at = prefs(context).getString("$widget", null); val gone = at?.startsWith(GONE) == true; val ref = at?.removePrefix(GONE); val p = s.row("pins", ref)
    val color = if (p == null) Couleurs.accent("jaune") else Couleurs.parse(p.optString("color")); val ink = Couleurs.inkOn(color)
    v.setInt(R.id.papier, "setColorFilter", color); v.setInt(R.id.bandeau, "setColorFilter", Couleurs.mix(color, Couleurs.INK, 0.1))
    v.setTextColor(R.id.titre, ink); v.setTextColor(R.id.vide, ink)
    if (p == null || gone || !Regles.pinOn(s, p)) {
      v.setViewVisibility(R.id.haut, View.GONE); v.setViewVisibility(R.id.lignes, View.GONE); v.setViewVisibility(R.id.vide, View.VISIBLE)
      v.setTextViewText(R.id.vide, if (ref == null) dit("Touchez pour choisir un pense-bête.", "Tap to choose a sticky note.", "Toca para elegir una nota adhesiva.")
        else if (p == null || gone) left(p != null)
        else if (s.setting("usePins", true)) dit("Les notes sont éteintes dans Paramètres.", "Notes are turned off in Settings.", "Las notas están desactivadas en Configuración.")
        else dit("Les pense-bêtes sont éteints dans Paramètres.", "Sticky notes are turned off in Settings.", "Las notas adhesivas están desactivadas en Configuración."))
      v.setOnClickPendingIntent(android.R.id.background, if (ref == null) choose(context, widget) else if (p == null || gone) Rappels.open(context, 14) { putExtra(MainActivity.VIEW, "pins") } else Rappels.open(context, 10))
      return v
    }
    val c = Regles.pinContent(s, p); val kind = p.optString("kind")
    val head = when (s.setting("pinHead", "titre")) { "rien" -> ""; "type" -> Regles.pinKind(kind); else -> c.head }
    val edit = Rappels.open(context, 11) { putExtra(MainActivity.PIN, p.getString("id")).setData(Uri.fromParts("pense", p.getString("id"), null)) }
    v.setViewVisibility(R.id.haut, if (head.isBlank()) View.GONE else View.VISIBLE); v.setTextViewText(R.id.titre, head)
    v.setOnClickPendingIntent(R.id.haut, edit); v.setOnClickPendingIntent(android.R.id.background, edit)
    val empty = if (c.text != null) c.text.isBlank() else c.items.isEmpty()
    v.setViewVisibility(R.id.lignes, if (empty) View.GONE else View.VISIBLE); v.setViewVisibility(R.id.vide, if (empty) View.VISIBLE else View.GONE)
    if (empty) { v.setTextViewText(R.id.vide, if (c.text != null) dit("Touchez pour écrire.", "Tap to write.", "Toca para escribir.") else dit("Rien à faire dans cette liste.", "Nothing to do in this list.", "Nada pendiente en esta lista.")); return v }
    val rows = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2)
    if (c.text != null) rows.addItem(0, RemoteViews(context.packageName, R.layout.widget_texte).apply { setTextViewText(R.id.texte, c.text.take(TEXT)); setTextColor(R.id.texte, ink); setOnClickFillInIntent(R.id.texte, Intent()) })
    else c.items.take(ROWS).forEach { rows.addItem(number(it.id), line(context, R.layout.widget_ligne, it.text, it.done, ink, ink).apply { setOnClickFillInIntent(R.id.ligne, Intent().putExtra(Geste.WHAT, if (it.step) Geste.STEP else Geste.CHECK).putExtra(Geste.ID, it.id)) }) }
    RemoteViewsCompat.setRemoteAdapter(context, v, widget, R.id.lignes, rows.build())
    // Cocher se fait sans quitter l'écran d'accueil ; toucher un texte ouvre l'application.
    v.setPendingIntentTemplate(R.id.lignes, if (c.text != null) edit(context, p.getString("id")) else template(context))
    return v
  }

  /** Le dernier texte d'un widget qui s'en va. Il ne reste visible que là où l'écran d'accueil garde le cadre. */
  private fun left(kept: Boolean): String = (if (kept) dit("Retiré. Ce pense-bête reste dans Todo Mana.", "Removed. This sticky note stays in Todo Mana.", "Quitada. Esta nota adhesiva sigue en Todo Mana.") else dit("Ce pense-bête a été supprimé.", "This sticky note was deleted.", "Esta nota adhesiva se eliminó.")) + "\n\n" +
    dit("Pour enlever ce cadre, appuyez longtemps dessus, puis glissez-le vers « Supprimer ».", "To remove this frame, press and hold it, then drag it to “Remove”.", "Para quitar este marco, mantenlo pulsado y arrástralo hasta «Quitar» («Eliminar» en algunos teléfonos).")

  fun day(context: Context, s: Etat, widget: Int): RemoteViews {
    val v = RemoteViews(context.packageName, R.layout.widget_journee); val accent = Couleurs.accent(s.setting("accent", "jaune")); val ink = Couleurs.inkOn(accent); val look = Look(context, s)
    look.paint(v, R.id.papier, "setColorFilter", 0xFFFBFAFD.toInt(), 0xFF1C1A28.toInt()); v.setInt(R.id.bandeau, "setColorFilter", accent)
    v.setTextColor(R.id.titre, ink); v.setInt(R.id.plus, "setColorFilter", ink); look.paint(v, R.id.vide, "setTextColor", 0xFF5A5573.toInt(), 0xFFB8B3CF.toInt())
    v.setOnClickPendingIntent(R.id.titre, Rappels.open(context, 12) { putExtra(MainActivity.VIEW, "day") }); v.setOnClickPendingIntent(R.id.vide, Rappels.open(context, 12) { putExtra(MainActivity.VIEW, "day") })
    v.setOnClickPendingIntent(R.id.plus, Rappels.open(context, 13) { putExtra(MainActivity.VIEW, "day").putExtra(MainActivity.ADD, true) })
    // La mise en page porte des textes, que l'écran d'accueil lirait dans la langue du téléphone : on donne ceux de Todo Mana.
    v.setTextViewText(R.id.titre, dit("Ma journée", "My Day", "Mi día")); v.setContentDescription(R.id.plus, dit("Ajouter une tâche à Ma journée", "Add a task to My Day", "Añadir una tarea a Mi día"))
    v.setTextViewText(R.id.vide, dit("Rien de prévu pour l’instant. Touchez pour ouvrir Ma journée.", "Nothing planned yet. Tap to open My Day.", "Nada previsto por ahora. Toca para abrir Mi día."))
    val tasks = Regles.myDay(s, Regles.today())
    v.setViewVisibility(R.id.lignes, if (tasks.isEmpty()) View.GONE else View.VISIBLE); v.setViewVisibility(R.id.vide, if (tasks.isEmpty()) View.VISIBLE else View.GONE)
    if (tasks.isEmpty()) return v
    val rows = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
    for (t in tasks.take(ROWS)) {
      val id = t.getString("id"); val r = line(context, R.layout.widget_tache, t.optString("title"), t.optBoolean("done"), 0, 0)
      look.paint(r, R.id.texte, "setTextColor", Couleurs.INK, 0xFFF4F2FB.toInt()); look.paint(r, R.id.coche, "setColorFilter", 0xFF5A5573.toInt(), 0xFFB8B3CF.toInt())
      r.setOnClickFillInIntent(R.id.coche, Intent().putExtra(Geste.WHAT, Geste.CHECK).putExtra(Geste.ID, id)); r.setOnClickFillInIntent(R.id.texte, Intent().putExtra(Geste.WHAT, Geste.OPEN).putExtra(Geste.ID, id))
      rows.addItem(number(id), r)
    }
    RemoteViewsCompat.setRemoteAdapter(context, v, widget, R.id.lignes, rows.build())
    // Une seule adresse pour toute la liste : une activité invisible, qui peut aussi bien cocher qu'ouvrir la tâche.
    v.setPendingIntentTemplate(R.id.lignes, PendingIntent.getActivity(context, 0, Intent(context, GesteActivity::class.java).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or mutable))
    return v
  }

  private fun line(context: Context, layout: Int, text: String, done: Boolean, ink: Int, box: Int) = RemoteViews(context.packageName, layout).apply {
    setImageViewResource(R.id.coche, if (done) R.drawable.case_cochee else R.drawable.case_vide)
    setTextViewText(R.id.texte, if (done) SpannableString(text).apply { setSpan(StrikethroughSpan(), 0, length, Spanned.SPAN_INCLUSIVE_EXCLUSIVE) } else text)
    setContentDescription(R.id.coche, (if (done) dit("Rouvrir : ", "Reopen: ", "Reabrir: ") else dit("Terminer : ", "Complete: ", "Completar: ")) + text)
    if (ink != 0) { setTextColor(R.id.texte, ink); setInt(R.id.coche, "setColorFilter", box) }
    setInt(R.id.coche, "setImageAlpha", if (done) 190 else 255)
  }
  private fun number(id: String): Long = runCatching { java.util.UUID.fromString(id).let { it.mostSignificantBits xor it.leastSignificantBits } }.getOrDefault(id.hashCode().toLong())
  private val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
  private fun template(context: Context) = PendingIntent.getBroadcast(context, 0, Intent(context, Geste::class.java), PendingIntent.FLAG_UPDATE_CURRENT or mutable)
  private fun edit(context: Context, pin: String) = PendingIntent.getActivity(context, 0, Intent(context, GesteActivity::class.java).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK).setData(Uri.fromParts("pense", pin, null)), PendingIntent.FLAG_UPDATE_CURRENT or mutable)
  private fun choose(context: Context, widget: Int) = PendingIntent.getActivity(context, widget, Intent(context, ChoixActivity::class.java).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  /** Demande à Android de poser un widget : la personne accepte dans une fenêtre du système. Faux si son écran d'accueil ne le permet pas. */
  fun ask(context: Context, pin: String?): Boolean {
    // Retiré à l'instant, et encore sur l'écran d'accueil : il y reprend sa place, sans rien demander.
    if (pin != null && swap(context, GONE + pin, pin).isNotEmpty()) return true
    val m = AppWidgetManager.getInstance(context); if (!m.isRequestPinAppWidgetSupported) return false
    val target = ComponentName(context, if (pin == null) Journee::class.java else PenseBete::class.java)
    val done = pin?.let { PendingIntent.getBroadcast(context, 0, Intent(context, Geste::class.java).setData(Uri.fromParts("pense", it, null)).putExtra(Geste.WHAT, Geste.PLACED).putExtra(Geste.ID, it), PendingIntent.FLAG_UPDATE_CURRENT or mutable) }
    val preview = pin?.let { Bundle().apply { putParcelable(AppWidgetManager.EXTRA_APPWIDGET_PREVIEW, still(context, Donnees.of(context).state("tasks", "steps", "lists", "notes", "pins", "settings"), it)) } }
    return m.requestPinAppWidget(target, preview, done)
  }
  /** Aperçu montré par Android avant d'accepter : le même papier, sans liste, que l'aperçu ne sait pas afficher. */
  private fun still(context: Context, s: Etat, pin: String): RemoteViews? {
    val p = s.row("pins", pin) ?: return null; val c = Regles.pinContent(s, p); val color = Couleurs.parse(p.optString("color")); val ink = Couleurs.inkOn(color)
    return RemoteViews(context.packageName, R.layout.widget_apercu).apply {
      setInt(R.id.papier, "setColorFilter", color); setTextColor(R.id.titre, ink); setTextColor(R.id.texte, ink)
      setViewVisibility(R.id.titre, if (c.head.isBlank()) View.GONE else View.VISIBLE); setTextViewText(R.id.titre, c.head)
      setTextViewText(R.id.texte, c.text?.take(300) ?: c.items.filter { !it.done }.take(6).joinToString("\n") { "– " + it.text })
    }
  }

  /** Clair ou sombre : le choix fait dans Todo Mana, ou celui du téléphone, que le widget suit alors tout seul à partir d'Android 12. */
  private class Look(context: Context, s: Etat) {
    private val theme = s.setting("theme", "windows"); private val night = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    fun paint(v: RemoteViews, id: Int, method: String, light: Int, dark: Int) {
      if (theme == "windows" && Build.VERSION.SDK_INT >= 31) v.setColorInt(id, method, light, dark) else v.setInt(id, method, if (theme == "sombre" || theme == "windows" && night) dark else light)
    }
  }
}

open class Papier : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = work(context) { Widgets.draw(it) }
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle?) = work(context) { Widgets.draw(it) }
  protected fun work(context: Context, f: (Context) -> Unit) { val done = goAsync(); val app = context.applicationContext; Suites.later { try { f(app) } finally { done?.finish() } } }
}
class PenseBete : Papier() { override fun onDeleted(context: Context, ids: IntArray) = work(context) { Widgets.detach(it, ids) } }
class Journee : Papier()

/** Un doigt sur un widget : cocher une tâche ou une étape, ou la réponse d'Android quand un widget vient d'être posé. */
class Geste : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val done = goAsync(); val app = context.applicationContext; val what = intent.getStringExtra(WHAT); val id = intent.getStringExtra(ID) ?: return done.finish(); val widget = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0)
    Suites.later { try { if (what == PLACED) { if (widget != 0) Widgets.attach(app, widget, id) } else check(app, what, id) } finally { done.finish() } }
  }
  companion object {
    const val WHAT = "geste"; const val ID = "id"
    const val CHECK = "tache"; const val STEP = "etape"; const val OPEN = "ouvrir"; const val PLACED = "pose"
    fun check(context: Context, what: String?, id: String) {
      val s = Donnees.of(context).state("tasks", "steps", "pins", "files", "alarms", "reminded")
      if (what == STEP) s.row("steps", id)?.let { Suites.commit(context, s, listOf(Regles.op("steps", id, mapOf("done" to !it.optBoolean("done"))))) }
      else {
        // Comme pont.ts : la suivante d'une tâche en retard peut avoir un rappel déjà passé, qui ne sonne pas.
        val ops = Regles.toggleTask(s, id, Regles.today(), Instant.now()); val now = Regles.minute()
        Suites.commit(context, s, ops + ops.mapNotNull { o -> o.takeIf { it.getString("table") == "tasks" }?.optJSONObject("set")?.text("reminder")?.takeIf { it <= now }?.let { Regles.op("reminded", o.getString("id"), mapOf("at" to it)) } })
      }
    }
  }
}
/** La même chose depuis une liste où un texte peut aussi ouvrir l'application. Elle n'affiche rien et se ferme aussitôt. */
class GesteActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val id = intent.getStringExtra(Geste.ID); val pin = intent.data?.schemeSpecificPart
    if (id != null && intent.getStringExtra(Geste.WHAT) != Geste.OPEN) { val app = applicationContext; Suites.later { Geste.check(app, Geste.CHECK, id) } }
    else startActivity(Intent(this, MainActivity::class.java).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK).apply { if (id != null) putExtra(MainActivity.TASK, id) else if (pin != null) putExtra(MainActivity.PIN, pin) })
    finish()
  }
}
