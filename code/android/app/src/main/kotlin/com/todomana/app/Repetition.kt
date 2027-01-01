package com.todomana.app

import org.json.JSONObject
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.YearMonth
import java.time.temporal.ChronoUnit

/**
 * La répétition d'une tâche, comme src/coeur/repetition.ts : le rythme tient dans le texte « repeat », par exemple « semaine;n=2;jours=1,4;fin=2027-06-30 ».
 * Les exemples de tests/coeur/android.test.ts vérifient que les deux écritures donnent les mêmes dates.
 */
data class Rythme(
  val unit: String, val n: Int = 1, /** 1 : lundi. */ val days: List<Int> = emptyList(), /** « le premier lundi » : 1 et 1 ; -1 : le dernier. */ val nth: Pair<Int, Int>? = null,
  /** Compté du jour où la tâche est terminée. */ val after: Boolean = false, val until: String? = null, val left: Int? = null, /** La date du rythme, quand celle de la tâche a été changée pour cette fois. */ val planned: String? = null,
) {
  /** L'écriture la plus simple : celle d'avant la 0.4.6.1, quand elle suffit. */
  fun write(): String {
    val chosen = if (unit == "semaine" && !after) days.distinct().sorted() else emptyList(); val on = if (unit == "mois" && !after) nth else null
    val more = listOfNotNull("n=$n".takeIf { n != 1 }, "jours=${chosen.joinToString(",")}".takeIf { chosen.isNotEmpty() }, on?.let { "le=${it.first},${it.second}" }, "fini".takeIf { after }, until?.let { "fin=$it" }, left?.let { "fois=$it" }, planned?.let { "prevu=$it" })
    return if (chosen.isNotEmpty() && more.size == 1) (if (chosen == WORK) "ouvres" else "jours:${chosen.joinToString(",")}") else (listOf(unit) + more).joinToString(";")
  }
  /** La date du rythme qui suit « d ». */
  private fun step(d: LocalDate, day: Int): LocalDate = when {
    unit == "jour" -> d.plusDays(n.toLong())
    unit == "semaine" && days.isEmpty() -> d.plusWeeks(n.toLong())
    unit == "semaine" -> { val here = d.dayOfWeek.value; val later = days.firstOrNull { it > here }; d.plusDays(if (later != null) (later - here).toLong() else 7L * n - here + days[0]) }
    unit == "mois" && nth != null -> nthDay(YearMonth.from(d).plusMonths(n.toLong()), nth)
    else -> months(d, if (unit == "mois") n.toLong() else 12L * n, day)
  }
  /** La première date du rythme, ce jour-là ou après. */
  fun first(from: LocalDate, day: Int?): LocalDate {
    if (after || unit == "jour" || unit == "an") return from
    if (unit == "semaine") { var d = from; while (days.isNotEmpty() && d.dayOfWeek.value !in days) d = d.plusDays(1); return d }
    fun here(m: LocalDate) = if (nth != null) nthDay(YearMonth.from(m), nth) else months(m, 0, day ?: from.dayOfMonth)
    return here(from).takeIf { it >= from } ?: here(from.plusMonths(1))
  }
  /** La date après celle-ci, jamais dans le passé. « done » : le jour où la tâche est terminée. Null : il n'y en a plus. */
  fun next(due: String, done: String, day: Int?): String? {
    if (left == 1) return null
    val base = LocalDate.parse((planned ?: due).take(10)); val end = LocalDate.parse(done); val from = LocalDate.parse(due.take(10)); val anchor = day ?: base.dayOfMonth
    var d = base
    if (after) d = copy(days = emptyList(), nth = null).step(end, end.dayOfMonth)
    else { var i = 0; while (i < 40000 && (i == 0 || d < end || d <= from)) { d = step(d, anchor); i++ } }
    return if (until != null && d > LocalDate.parse(until)) null else d.toString()
  }

  companion object {
    private val WORK = listOf(1, 2, 3, 4, 5); private val DAYS = Regex("[1-7](,[1-7])*"); private val NTH = Regex("(-1|[1-4]),([1-7])"); private val COUNT = Regex("[1-9]\\d{0,2}")
    private fun days(v: String): List<Int>? = if (DAYS.matches(v)) v.split(',').map(String::toInt).distinct().sorted() else null
    private fun count(v: String, max: Int): Int? = v.takeIf(COUNT::matches)?.toInt()?.takeIf { it <= max }
    private fun day(v: String): String? = v.takeIf { Horaire.isDay(it) }
    private fun months(d: LocalDate, n: Long, day: Int): LocalDate { val m = YearMonth.from(d).plusMonths(n); return m.atDay(minOf(day, m.lengthOfMonth())) }
    private fun nthDay(m: YearMonth, x: Pair<Int, Int>): LocalDate {
      val day = DayOfWeek.of(x.second)
      if (x.first < 0) { var d = m.atEndOfMonth(); while (d.dayOfWeek != day) d = d.minusDays(1); return d }
      var d = m.atDay(1); while (d.dayOfWeek != day) d = d.plusDays(1); return d.plusWeeks(x.first - 1L)
    }
    /** Null : aucun rythme, ou un rythme que cette version ne connaît pas. */
    fun read(r: String?): Rythme? {
      if (r == null) return null
      if (r == "ouvres") return Rythme("semaine", days = WORK)
      if (r.startsWith("jours:")) return days(r.drop(6))?.let { Rythme("semaine", days = it) }
      val parts = r.split(';'); val unit = parts[0]; if (unit !in setOf("jour", "semaine", "mois", "an")) return null
      var x = Rythme(unit)
      for (p in parts.drop(1)) {
        val k = p.substringBefore('='); val v = p.substringAfter('=', "").substringBefore('=')
        x = when {
          k == "n" -> x.copy(n = count(v, 99) ?: return null)
          k == "jours" && unit == "semaine" -> x.copy(days = days(v) ?: return null)
          k == "le" && unit == "mois" -> x.copy(nth = NTH.matchEntire(v)?.destructured?.let { (a, b) -> a.toInt() to b.toInt() } ?: return null)
          k == "fini" && v.isEmpty() -> x.copy(after = true)
          k == "fin" -> x.copy(until = day(v) ?: return null)
          k == "fois" -> x.copy(left = count(v, 999) ?: return null)
          k == "prevu" -> x.copy(planned = day(v) ?: return null)
          else -> return null
        }
      }
      return x
    }
  }
}

/** Le début et la fin d'une tâche, comme src/coeur/horaire.ts : ils sont relus à partir de l'échéance, qui est le jour de la fin. */
object Horaire {
  private val DAY = Regex("\\d{4}-\\d{2}-\\d{2}"); private val TIME = Regex("T([01]\\d|2[0-3]):[0-5]\\d")
  fun isDay(v: String): Boolean = DAY.matches(v) && runCatching { LocalDate.parse(v) }.isSuccess
  /** « h » vide : sans heure. */
  data class Point(val d: LocalDate, val h: String) { fun at(): LocalDateTime = LocalDateTime.parse("${d}T${h.ifEmpty { "00:00" }}"); fun write() = if (h.isEmpty()) "$d" else "${d}T$h"; fun plus(n: Long) = copy(d = d.plusDays(n)) }
  data class Span(val s: Point, val e: Point?) {
    /** Le dernier jour occupé. Une tâche qui finit à minuit n'occupe pas le jour qui commence. */
    fun last(): LocalDate = if (e == null) s.d else if (e.h == "00:00" && e.d > s.d) e.d.minusDays(1) else e.d
  }
  private fun read(v: String?): Point? = if (v == null || !isDay(v.take(10))) null else if (v.length == 10) Point(LocalDate.parse(v), "") else if (TIME.matches(v.drop(10))) Point(LocalDate.parse(v.take(10)), v.drop(11)) else null
  /** L'horaire d'une tâche, réglé sur cette échéance. Null si elle n'en a pas. */
  fun of(t: JSONObject, due: String?): Span? {
    if (due == null || !isDay(due)) return null
    val s = read(t.text("start_at")) ?: return null; val e = read(t.text("end_at"))?.takeIf { it.h.isEmpty() == s.h.isEmpty() && it.at() > s.at() }
    val x = Span(s, e); val n = ChronoUnit.DAYS.between(x.last(), LocalDate.parse(due)); return Span(s.plus(n), e?.plus(n))
  }
  /** Ce qui change quand l'échéance change. Rien si la tâche n'a pas d'horaire. */
  fun followed(t: JSONObject, due: String): Map<String, String?> { if (t.text("start_at") == null && t.text("end_at") == null) return emptyMap(); val x = of(t, due); return mapOf("start_at" to x?.s?.write(), "end_at" to x?.e?.write()) }
}
