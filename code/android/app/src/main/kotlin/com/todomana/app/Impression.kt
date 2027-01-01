package com.todomana.app

import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintAttributes.MediaSize
import android.print.PrintDocumentAdapter
import android.print.PrintManager
import android.webkit.WebView
import java.util.Locale

/** Imprimer la feuille de src/interface/Print.tsx, ou l'enregistrer en PDF : l'écran d'impression d'Android propose les deux. */
object Impression {
  /** Là où le papier est au format américain. */
  private val LETTER = setOf("US", "CA", "MX", "PH", "CO", "CL", "VE", "GT", "CR", "PA", "PR", "DO", "SV", "NI", "HN")
  fun size(country: String, wide: Boolean): MediaSize = (if (country in LETTER) MediaSize.NA_LETTER else MediaSize.ISO_A4).let { if (wide) it.asLandscape() else it }
  /** « done » : Android a tout lu, ou la personne a renoncé. La page peut alors retirer sa feuille. Faux : ce téléphone ne sait pas imprimer. */
  fun start(activity: Activity, page: WebView, name: String, wide: Boolean, done: () -> Unit): Boolean {
    val printer = activity.getSystemService(PrintManager::class.java); if (printer == null || !activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PRINTING)) return false
    printer.print(name, Suivi(page.createPrintDocumentAdapter(name), done), PrintAttributes.Builder().setMediaSize(size(Locale.getDefault().country, wide)).build()); return true
  }
  private class Suivi(private val real: PrintDocumentAdapter, private val done: () -> Unit) : PrintDocumentAdapter() {
    override fun onStart() = real.onStart()
    override fun onLayout(old: PrintAttributes?, new: PrintAttributes?, stop: CancellationSignal?, answer: LayoutResultCallback?, extras: Bundle?) = real.onLayout(old, new, stop, answer, extras)
    override fun onWrite(pages: Array<out PageRange>?, to: ParcelFileDescriptor?, stop: CancellationSignal?, answer: WriteResultCallback?) = real.onWrite(pages, to, stop, answer)
    override fun onFinish() { real.onFinish(); done() }
  }
}
