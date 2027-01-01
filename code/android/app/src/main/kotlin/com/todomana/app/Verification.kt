package com.todomana.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.view.Window
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import com.getcapacitor.JSObject
import java.io.ByteArrayInputStream

/**
 * Captcha avant l'envoi d'un message au support : la page du site dans une page à part, sans aucun accès à Todo Mana. Mêmes règles que src/windows/verification.ts.
 * Elle travaille d'abord derrière l'application, car Cloudflare ne demande le plus souvent rien. Elle ne se montre que s'il faut cocher la case, ou si la réponse tarde, et seulement quand la personne vient de demander l'envoi.
 * Ne pas changer le nom de navigateur de cette page : Turnstile refuse alors de répondre.
 */
class Verification private constructor(private val activity: Activity, private val page: Uri, private val asked: Boolean, private val done: (JSObject) -> Unit) {
  private val clock = Handler(Looper.getMainLooper()); private var view: WebView? = null; private var box: Dialog? = null; private var over = false
  private val late = Runnable { show() }; private val gone = Runnable { wait("personne") }

  private fun end(x: JSObject) {
    if (over) return
    over = true; clock.removeCallbacksAndMessages(null); view?.let { (it.parent as? ViewGroup)?.removeView(it); it.stopLoading(); it.destroy() }; view = null; runCatching { box?.dismiss() }; if (now === this) now = null; done(x)
  }
  private fun wait(why: String) = end(JSObject().put("wait", why))
  private fun show() {
    if (over || box != null) return
    if (!asked || activity.isFinishing || activity.isDestroyed) return wait("personne")
    val v = view ?: return; val d = Dialog(activity); d.requestWindowFeature(Window.FEATURE_NO_TITLE)
    (v.parent as? ViewGroup)?.removeView(v); d.setContentView(v, size()); d.setCanceledOnTouchOutside(false); d.setOnCancelListener { wait("personne") }
    box = d; clock.removeCallbacksAndMessages(null); clock.postDelayed(gone, SHOWN); d.show()
  }
  private fun size(): FrameLayout.LayoutParams { val one = activity.resources.displayMetrics.density; return FrameLayout.LayoutParams((340 * one).toInt(), (330 * one).toInt()) }
  /** La réponse est à la fin de l'adresse : #jeton=…, #personne, #erreur=…. */
  private fun read(url: String) {
    val mark = Uri.parse(url).encodedFragment.orEmpty(); val value = Uri.decode(mark.substringAfter('=', ""))
    when (mark.substringBefore('=')) { "jeton" -> if (value.isNotEmpty()) end(JSObject().put("token", value)); "personne" -> show(); "erreur" -> if (value == "script") wait("reseau") else show() }
  }

  @SuppressLint("SetJavaScriptEnabled") private fun start() {
    val v = WebView(activity); view = v
    v.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false }
    v.webViewClient = object : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, r: WebResourceRequest) = r.isForMainFrame && r.url.host != page.host
      override fun shouldInterceptRequest(view: WebView, r: WebResourceRequest): WebResourceResponse? = if (allowed(r.url, page)) null else WebResourceResponse("text/plain", "utf-8", 403, "Refus", emptyMap(), ByteArrayInputStream(ByteArray(0)))
      // Android peut arrêter cette page pour reprendre de la mémoire : sans réponse ici, il fermerait tout Todo Mana.
      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { clock.post { wait("personne") }; return true }
      override fun onReceivedError(view: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) clock.post { wait("reseau") } }
      override fun onReceivedHttpError(view: WebView, r: WebResourceRequest, e: WebResourceResponse) { if (r.isForMainFrame) clock.post { wait("reseau") } }
      override fun doUpdateVisitedHistory(view: WebView, url: String, again: Boolean) { clock.post { if (!over) read(url) } }
    }
    // Derrière la page de Todo Mana, qui la couvre : Android fait ainsi travailler la vérification à sa vitesse normale.
    activity.findViewById<ViewGroup>(android.R.id.content).addView(v, 0, size())
    clock.postDelayed(late, HIDDEN); v.loadUrl(page.toString())
  }

  companion object {
    private const val HIDDEN = 8_000L; private const val SHOWN = 180_000L; private const val TURNSTILE = "challenges.cloudflare.com"
    private var now: Verification? = null
    fun allowed(url: Uri, page: Uri): Boolean = url.scheme !in listOf("http", "https", "ws", "wss") || url.scheme != "http" && (url.host == page.host || url.host == TURNSTILE)
    /** À appeler sur le fil de l'écran. Une seule vérification à la fois. */
    fun start(activity: Activity, page: String, asked: Boolean, done: (JSObject) -> Unit) {
      val to = Uri.parse(page); require(to.scheme == "https" && to.host == "todomana.kasup.nc") { "Adresse refusée" }
      now?.wait("personne"); now = Verification(activity, to, asked, done).also { it.start() }
    }
    /** L'écran se ferme : la vérification aussi. */
    fun stop(activity: Activity) { now?.takeIf { it.activity === activity }?.wait("personne") }
  }
}
