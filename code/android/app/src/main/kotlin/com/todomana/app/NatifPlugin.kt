package com.todomana.app

import android.Manifest
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.concurrent.thread

/** Ce que l'interface demande au téléphone. src/mobile/natif.ts décrit les mêmes fonctions, avec leurs types. */
@CapacitorPlugin(name = "Natif", permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])])
class NatifPlugin : Plugin() {
  private val app get() = context.applicationContext
  private val data get() = Donnees.of(app)
  private val files by lazy { Fichiers(app) }
  private val vault by lazy { Coffre(app) }

  override fun handleOnDestroy() { MiseAJour.heard = null; Verification.stop(activity); runCatching { data.unlisten(this) } }
  override fun handleOnConfigurationChanged(newConfig: Configuration) { notifyListeners("night", JSObject().put("on", newConfig.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES)) }
  override fun handleOnResume() { notifyListeners("resume", state()) }
  override fun handleOnPause() { notifyListeners("pause", JSObject()) }
  fun back(): Boolean = hasListeners("back").also { if (it) notifyListeners("back", JSObject()) }
  fun go() { if (hasListeners("go")) (activity as? Ecran)?.take()?.let { notifyListeners("go", it) } }

  /** Une demande au réseau attend longtemps : elle a son propre fil, pour ne pas retenir les enregistrements. */
  private fun answer(call: PluginCall, @Suppress("UNUSED_PARAMETER") slow: Boolean, work: () -> JSObject) { thread(name = "todomana-reseau") { answer(call) { work() } } }
  private inline fun answer(call: PluginCall, work: () -> JSObject?) { try { val r = work(); if (r == null) call.resolve() else call.resolve(r) } catch (e: Exception) { call.reject(e.message ?: dit("Erreur du téléphone", "Phone error", "Error del teléfono"), e) } }
  /** « getLong » de Capacitor rend « null » pour tout nombre qui tient dans un Int : la page n'en fait pas la différence. */
  private fun whole(call: PluginCall, key: String): Long = (call.data.opt(key) as? Number)?.toLong() ?: throw IllegalArgumentException("Il manque « $key »")
  private fun need(call: PluginCall, key: String): String = call.getString(key) ?: throw IllegalArgumentException("Il manque « $key »")

  // ---------------------------------------------------------------- données

  /** Ce qui peut changer pendant que Todo Mana est à l'arrière-plan. */
  private fun state() = JSObject().put("rev", runCatching { data.rev }.getOrDefault(0)).put("notifications", Rappels.allowed(app)).put("night", (activity as? Ecran)?.night() ?: false)
    .put("canPin", Build.VERSION.SDK_INT >= 26 && AppWidgetManager.getInstance(app).isRequestPinAppWidgetSupported)

  @PluginMethod fun open(call: PluginCall) = answer(call) {
    val s = data; val screen = activity as? Ecran
    if (screen?.role == "main") Widgets.settle(app)
    Rappels.ring(app)
    // Gardé jusqu'à ce que la page écoute : elle ne manque aucune modification.
    s.listen(this) { ops, _ -> notifyListeners("change", JSObject().put("ops", ops), true) }
    val rows = JSONObject(); for (t in s.tables.keys) rows.put(t, JSONObject(s.rows(t) as Map<*, *>))
    val name = Settings.Global.getString(context.contentResolver, "device_name")?.ifBlank { null } ?: "${Build.MANUFACTURER} ${Build.MODEL}"
    Suites.later { Widgets.draw(app) }
    if (screen?.role == "main") Suites.later { runCatching { files.tidy() } }
    state().put("state", rows).put("marks", s.marks()).put("role", screen?.role ?: "main").put("go", screen?.take()).put("version", BuildConfig.VERSION_NAME).put("trial", BuildConfig.FLAVOR == "essai").put("depot", BuildConfig.DEPOT).put("made", BuildConfig.MADE).put("madeOn", BuildConfig.MADE_ON).put("code", BuildConfig.VERSION_CODE)
      .put("device", name.replaceFirstChar(Char::uppercase)).put("android", Build.VERSION.SDK_INT).put("files", files.root.path)
  }
  /** La page est dessinée : l'image de démarrage peut partir. */
  @PluginMethod fun ready(call: PluginCall) = answer(call) { (activity as? Ecran)?.painted(); null }
  /** « queue » : à envoyer aussi en ligne. Faux pour ce qui en vient. */
  @PluginMethod fun commit(call: PluginCall) = answer(call) { val ops = call.getArray("ops") ?: JSArray(); data.change(ops, this, call.getBoolean("queue", true)!!); Suites.after(app, ops, true); null }
  @PluginMethod fun rev(call: PluginCall) = answer(call) { JSObject().put("rev", data.rev) }
  @PluginMethod fun mark(call: PluginCall) = answer(call) { data.put(need(call, "key"), need(call, "value")); if (call.getString("key") == "wiped") data.purge(); null }
  @PluginMethod fun marks(call: PluginCall) = answer(call) { JSObject().put("marks", data.marks()) }
  @PluginMethod fun link(call: PluginCall) = answer(call) { data.link(need(call, "user")); null }
  @PluginMethod fun unlink(call: PluginCall) = answer(call) { data.unlink(); null }
  @PluginMethod fun merged(call: PluginCall) = answer(call) { data.merged(call.getArray("ops") ?: JSArray()); null }
  @PluginMethod fun outbox(call: PluginCall) = answer(call) { synchronized(data) { val (last, ops) = data.outbox(); JSObject().put("rev", data.rev).put("last", last).put("ops", ops) } }
  @PluginMethod fun outboxDone(call: PluginCall) = answer(call) { data.outboxDone(whole(call, "last")); null }
  @PluginMethod fun secret(call: PluginCall) = answer(call) { require(need(call, "name") != MiseAJour.KEY); JSObject().put("value", vault.get(need(call, "name"))) }
  @PluginMethod fun keepSecret(call: PluginCall) = answer(call) { vault.put(need(call, "name"), need(call, "value")); null }

  // ---------------------------------------------------------------- écran, rappels et widgets

  @PluginMethod fun leave(call: PluginCall) = answer(call) { activity.runOnUiThread { (activity as? Ecran)?.leave() }; null }
  @PluginMethod fun theme(call: PluginCall) = answer(call) { val t = need(call, "theme"); app.getSharedPreferences("ecran", 0).edit().putString("theme", t).apply(); activity.runOnUiThread { Ecran.theme(activity, t) }; null }
  @PluginMethod fun askNotifications(call: PluginCall) {
    if (Rappels.allowed(app)) call.resolve(state())
    else if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.DENIED) requestPermissionForAlias("notifications", call, "asked")
    else call.resolve(state())
  }
  @PermissionCallback private fun asked(call: PluginCall) = call.resolve(state())
  /** Page d'Android où rallumer les notifications de Todo Mana. « sound » : celle des rappels, où se choisit leur son. */
  @PluginMethod fun openSettings(call: PluginCall) = answer(call) {
    val page = if (call.getBoolean("sound", false)!!) Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_CHANNEL_ID, Rappels.CHANNEL) else Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
    start(page.putExtra(Settings.EXTRA_APP_PACKAGE, app.packageName)); null
  }
  /** Garde la langue choisie, puis relance la page. */
  @PluginMethod fun setLanguage(call: PluginCall) = answer(call) { Langue.choose(app, need(call, "lang")); activity.runOnUiThread { (activity as? Ecran)?.speak() }; null }
  /** Une réponse du support arrivée pendant que la personne regarde ailleurs. */
  @PluginMethod fun supportReply(call: PluginCall) = answer(call) { Rappels.support(app, need(call, "talk"), need(call, "text")); null }
  @PluginMethod fun placeWidget(call: PluginCall) = answer(call) { JSObject().put("ok", Widgets.ask(app, call.getString("pin"))) }
  @PluginMethod fun removeWidget(call: PluginCall) = answer(call) { Widgets.retire(app, need(call, "pin")); null }
  @PluginMethod fun settle(call: PluginCall) = answer(call) { Widgets.settle(app); null }
  @PluginMethod fun chooseWidget(call: PluginCall) = answer(call) { val pin = need(call, "pin"); activity.runOnUiThread { (activity as? ChoixActivity)?.choose(pin) }; null }

  // ---------------------------------------------------------------- fichiers

  /** Demande des fichiers. Chacun est copié en attente, sauf ceux qui dépassent « max », rendus sans jeton. */
  @PluginMethod fun pickFiles(call: PluginCall) = answer(call) {
    val many = call.getBoolean("many", false)!!
    val intent = if (call.getBoolean("images", false)!!) ActivityResultContracts.PickVisualMedia().createIntent(app, PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
      else Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many)
    startActivityForResult(call, intent, "picked"); return
  }
  @ActivityCallback private fun picked(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    val clip = result.data?.clipData; val uris = if (result.resultCode != Activity.RESULT_OK) emptyList() else if (clip != null) (0 until clip.itemCount).map { clip.getItemAt(it).uri } else listOfNotNull(result.data?.data)
    val max = whole(call, "max")
    // La copie peut durer : jamais sur le fil de l'écran.
    execute { answer(call) {
      val out = JSArray()
      for (u in uris) { val i = files.info(u); val kept = if (i.size > max) null else files.take(u, i.name, max); out.put(JSObject().put("name", i.name).put("size", kept?.second?.length() ?: i.size).put("mime", i.mime).put("token", kept?.first ?: "").put("path", kept?.second?.path ?: "")) }
      JSObject().put("files", out)
    } }
  }
  /** Écrit un fichier en attente, par morceaux : une page ne peut pas tout envoyer d'un coup. */
  @PluginMethod fun stage(call: PluginCall) = answer(call) { val (token, file) = files.stage(need(call, "name")); file.createNewFile(); JSObject().put("token", token).put("path", file.path) }
  @PluginMethod fun append(call: PluginCall) = answer(call) { java.io.FileOutputStream(files.staged(need(call, "token")), true).use { it.write(Base64.decode(need(call, "data"), Base64.DEFAULT)) }; null }
  @PluginMethod fun keep(call: PluginCall) = answer(call) { files.keep(need(call, "token"), need(call, "id"), need(call, "name")); null }
  @PluginMethod fun forget(call: PluginCall) = answer(call) { files.forget(); null }
  @PluginMethod fun clean(call: PluginCall) = answer(call) { files.clean(call.getArray("keep")!!.toList<String>().toSet()); null }
  @PluginMethod fun drop(call: PluginCall) = answer(call) { files.drop(call.getArray("ids")!!.toList<String>()); null }
  @PluginMethod fun exists(call: PluginCall) = answer(call) { JSObject().put("ok", files.file(need(call, "id"), need(call, "name")).isFile) }
  @PluginMethod fun openFile(call: PluginCall) = answer(call) { val f = kept(call); JSObject().put("ok", !files.installs(f) && try { start(files.view(f)); true } catch (_: ActivityNotFoundException) { false }) }
  @PluginMethod fun shareFile(call: PluginCall) = answer(call) { val token = call.getString("token"); start(files.send(if (token != null) files.staged(token) else kept(call))); null }
  private fun kept(call: PluginCall): File = files.file(need(call, "id"), need(call, "name")).also { if (!it.isFile) throw IllegalStateException(dit("Ce fichier n’est plus sur ce téléphone.", "This file is no longer on this phone.", "Este archivo ya no está en este teléfono.")) }

  /** « Enregistrer sous » d'Android : la personne choisit le dossier, sur le téléphone ou dans un espace en ligne. */
  @PluginMethod fun saveAs(call: PluginCall) = answer(call) { val f = files.staged(need(call, "token")); startActivityForResult(call, Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(call.getString("mime") ?: files.mime(f.name)).putExtra(Intent.EXTRA_TITLE, f.name), "saved"); return }
  @ActivityCallback private fun saved(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    val uri = result.data?.data; if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("name", ""))
    execute { answer(call) { files.write(files.staged(need(call, "token")), uri); JSObject().put("name", files.info(uri).name) } }
  }
  @PluginMethod fun safety(call: PluginCall) = answer(call) { JSObject().put("where", files.safety(need(call, "token"), need(call, "name"))) }

  // ---------------------------------------------------------------- copies automatiques : voir Copies.kt

  /** « why » : ce qui l'a empêché, ou vide. */
  private fun copying(work: (JSObject) -> Unit): JSObject = JSObject().also { r -> r.put("why", try { work(r); "" } catch (e: Exception) { android.util.Log.w("TodoMana", "Copie automatique", e); Copies.why(e) }) }
  @PluginMethod fun copies(call: PluginCall) = answer(call, true) { copying { it.put("names", JSArray(Copies.names(app, need(call, "folder")))) } }
  @PluginMethod fun copyWrite(call: PluginCall) = answer(call, true) { copying { val from = files.staged(need(call, "token")); try { Copies.write(app, need(call, "folder"), from, need(call, "name")) } finally { from.delete() } } }
  /** La dernière copie relue : une seule à la fois reste sur le disque. */
  private var reread: java.io.File? = null
  @PluginMethod fun copyRead(call: PluginCall) = answer(call, true) { copying { r -> val (token, file) = files.stage(need(call, "name")); reread?.delete(); reread = file; Copies.read(app, need(call, "folder"), need(call, "name"), file); r.put("token", token).put("path", file.path) } }
  @PluginMethod fun copyDrop(call: PluginCall) = answer(call, true) { copying { Copies.drop(app, need(call, "folder"), need(call, "name")) } }
  @PluginMethod fun pickFolder(call: PluginCall) = answer(call) { startActivityForResult(call, Copies.ask(), "folder"); return }
  @ActivityCallback private fun folder(call: PluginCall?, result: ActivityResult) {
    if (call == null) return
    val uri = result.data?.data; if (result.resultCode != Activity.RESULT_OK || uri == null) return call.resolve(JSObject().put("folder", "").put("why", ""))
    execute { answer(call) { copying { it.put("folder", Copies.take(app, uri)) } } }
  }
  @PluginMethod fun openFolder(call: PluginCall) = answer(call) { JSObject().put("ok", Copies.show(need(call, "folder")).any { i -> runCatching { start(i) }.isSuccess }) }

  @PluginMethod fun print(call: PluginCall) = answer(call) {
    val name = need(call, "name"); val wide = call.getBoolean("wide", false)!!
    activity.runOnUiThread { runCatching { if (!Impression.start(activity, bridge.webView, name, wide) { call.resolve(JSObject().put("ok", true)) }) call.resolve(JSObject().put("ok", false)) }.onFailure { call.reject(it.message) } }; return
  }

  @PluginMethod fun openUrl(call: PluginCall) = answer(call) {
    // Un lien ou une adresse e-mail d'une note, déjà vérifié par linkOf. « otpauth » : la clé de la double authentification, pour l'application que la personne a choisie.
    val url = Uri.parse(need(call, "url")); val key = url.scheme == "otpauth" && url.host == "totp"; if (!key && url.scheme !in listOf("https", "http", "mailto")) throw IllegalArgumentException("Adresse refusée")
    JSObject().put("ok", try { start(Intent(Intent.ACTION_VIEW, url).apply { if (!key) addCategory(Intent.CATEGORY_BROWSABLE) }); true } catch (_: ActivityNotFoundException) { false })
  }
  @PluginMethod fun request(call: PluginCall) = answer(call, true) {
    val r = Appel.send(need(call, "url"), need(call, "method"), call.getObject("headers") ?: JSObject(), need(call, "body")); JSObject().put("status", r.status).put("type", r.type).put("body", r.body)
  }
  /** Captcha du support : voir Verification.kt. */
  @PluginMethod fun verify(call: PluginCall) = answer(call) {
    val url = need(call, "url"); val asked = call.getBoolean("asked", false)!!
    activity.runOnUiThread { runCatching { Verification.start(activity, url, asked) { call.resolve(it) } }.onFailure { call.reject(it.message) } }; return
  }

  // ---------------------------------------------------------------- mises à jour

  /** La liste des versions publiées, telle que GitHub la donne, ou celle des versions d'essai déposées. */
  @PluginMethod fun updates(call: PluginCall) = answer(call, true) { val r = MiseAJour.list(vault.get(MiseAJour.KEY)); JSObject().put("status", r.status).put("body", r.body) }
  /** Rend ce qui a empêché le téléchargement, ou rien : le fichier est alors contrôlé et prêt. */
  @PluginMethod fun downloadUpdate(call: PluginCall) = answer(call, true) { tried { val ref = call.getInt("ref"); MiseAJour.download(app, if (ref != null) MiseAJour.trialFile(ref) else need(call, "url"), whole(call, "size"), need(call, "sha256"), if (ref != null) vault.get(MiseAJour.KEY) else "") { notifyListeners("update", JSObject().put("percent", it)) }; MiseAJour.check(app) } }
  /** Clé GitHub d'une version d'essai : la garder, ou la retirer si elle est vide. Sans « value », dit seulement s'il y en a une : la page ne la relit jamais. */
  @PluginMethod fun updateKey(call: PluginCall) = answer(call) { call.getString("value")?.let { vault.put(MiseAJour.KEY, it) }; JSObject().put("has", vault.get(MiseAJour.KEY).isNotEmpty()) }
  @PluginMethod fun installUpdate(call: PluginCall) = answer(call, true) { MiseAJour.heard = { notifyListeners("update", JSObject().put("why", it)) }; tried { MiseAJour.install(app) } }
  private fun tried(work: () -> Unit) = JSObject().put("why", try { work(); "" } catch (e: MiseAJour.Souci) { e.why })

  private fun start(intent: Intent) = activity.startActivity(intent)
}
