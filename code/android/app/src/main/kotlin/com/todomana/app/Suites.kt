package com.todomana.app

import android.content.Context
import android.os.Handler
import android.os.HandlerThread
import org.json.JSONArray
import org.json.JSONObject

/** Ce qui doit suivre chaque modification, d'où qu'elle vienne : le prochain rappel, les notifications à retirer et les widgets. */
object Suites {
  private val thread by lazy { Handler(HandlerThread("todomana-suites").apply { start() }.looper) }
  private val REMIND = setOf("tasks", "alarms", "reminded")
  private val SHOWN = setOf("tasks", "steps", "lists", "notes", "pins", "settings")

  /** Pour un travail court, hors de l'écran : lire la base et redessiner. */
  fun later(delay: Long = 0, work: () -> Unit) { thread.postDelayed({ runCatching(work).onFailure { android.util.Log.e("TodoMana", "Suite impossible", it) } }, delay) }

  /** « wait » : la personne est peut-être en train d'écrire, on regroupe alors les modifications. */
  fun after(context: Context, ops: JSONArray, wait: Boolean) {
    val app = context.applicationContext; val list = (0 until ops.length()).map(ops::getJSONObject); val tables = list.map { it.getString("table") }.toSet()
    Rappels.hush(app, list)
    if (tables.any { it in REMIND }) again(PLAN, wait) { Rappels.plan(app) }
    if (tables.any { it in SHOWN }) again(DRAW, wait) { Widgets.draw(app) }
  }
  private val PLAN = Any(); private val DRAW = Any()
  private fun again(token: Any, wait: Boolean, work: () -> Unit) {
    thread.removeCallbacksAndMessages(token)
    val run = Runnable { runCatching(work).onFailure { android.util.Log.e("TodoMana", "Suite impossible", it) } }
    if (wait) thread.postAtTime(run, token, android.os.SystemClock.uptimeMillis() + 350) else thread.postAtTime(run, token, android.os.SystemClock.uptimeMillis())
  }

  /** Une modification décidée hors de l'écran : enregistrée, annoncée à l'écran s'il est ouvert, puis suivie d'effet. */
  fun commit(context: Context, state: Etat, ops: List<JSONObject>) {
    if (ops.isEmpty()) return
    val data = Donnees.of(context); val ready = Regles.ready(state, data.tables, ops, java.time.Instant.now())
    data.change(ready); after(context, ready, false)
  }
}
