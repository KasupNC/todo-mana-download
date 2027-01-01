package com.todomana.app

import android.app.LocaleManager
import android.content.Context
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/** Un texte dans la langue de Todo Mana. Les trois sont côte à côte, pour les relire ensemble. */
fun dit(fr: String, en: String, es: String): String = when (Langue.tag.take(2)) { "en" -> en; "es" -> es; else -> fr }

/**
 * La langue de Todo Mana, la même pour l'écran, les widgets et les rappels : celle choisie dans Paramètres, ou dans les réglages d'Android à partir d'Android 13.
 * Sans choix, c'est la première langue du téléphone que Todo Mana connaît, sinon l'anglais. Comme src/windows/langue.ts et src/langues/langue.ts.
 */
object Langue {
  private val KNOWN = listOf("fr", "en", "es"); private val REGION = mapOf("fr" to "fr-FR", "en" to "en-US", "es" to "es-ES")
  /** « en-GB » plutôt que « en » : les dates suivent les habitudes du pays. Lue une fois au lancement par Appli, puis à chaque changement. */
  @Volatile var tag = "fr-FR"

  private fun list(l: LocaleList): List<Locale> = (0 until l.size()).map(l::get)
  fun find(context: Context): String {
    val manager = if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager::class.java) else null
    val chosen = if (Build.VERSION.SDK_INT >= 33 && manager != null) list(manager.applicationLocales).firstOrNull()?.language else context.getSharedPreferences("ecran", Context.MODE_PRIVATE).getString("langue", null)
    return pick(chosen, list(if (Build.VERSION.SDK_INT >= 33 && manager != null) manager.systemLocales else Resources.getSystem().configuration.locales))
  }
  fun pick(chosen: String?, phone: List<Locale>): String {
    val l = chosen?.takeIf { it in KNOWN } ?: phone.map { it.language }.firstOrNull { it in KNOWN } ?: "en"
    return phone.takeIf { l != "fr" }?.firstOrNull { it.language == l && Regex("[A-Z]{2}").matches(it.country) }?.let { "$l-${it.country}" } ?: REGION.getValue(l)
  }
  /** Garde le choix de la personne. À partir d'Android 13, c'est Android qui le retient, et le montre dans ses propres réglages. */
  fun choose(context: Context, l: String) {
    require(l in KNOWN) { "Langue inconnue" }
    if (Build.VERSION.SDK_INT >= 33) context.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(l)
    else context.getSharedPreferences("ecran", Context.MODE_PRIVATE).edit().putString("langue", l).commit()
  }

  /** « lun. 28 décembre », « Mon, December 28 », « lun, 28 de diciembre ». */
  fun day(d: LocalDate, year: Boolean): String {
    val l = Locale.forLanguageTag(tag); val w = d.dayOfWeek.getDisplayName(TextStyle.SHORT, l); val m = d.month.getDisplayName(TextStyle.FULL, l); val n = d.dayOfMonth
    return dit("$w $n $m", if (tag == "en-US") "$w, $m $n" else "$w${if (year) "," else ""} $n $m", "$w, $n de $m") + if (year) dit(" ", if (tag == "en-US") ", " else " ", " de ") + d.year else ""
  }
  /** Une date dans une phrase : l'anglais garde la majuscule des jours et des mois. */
  fun low(v: String): String = if (tag.startsWith("en")) v.replace(Regex("^(Today|Tomorrow|Yesterday)")) { it.value.lowercase() } else v.lowercase()
  /** Sur douze heures pour qui a l'anglais des États-Unis. */
  fun clock(hm: String): String { if (tag != "en-US") return hm; val h = hm.take(2).toInt(); return "${if (h % 12 == 0) 12 else h % 12}:${hm.substring(3, 5)} ${if (h < 12) "AM" else "PM"}" }
}
