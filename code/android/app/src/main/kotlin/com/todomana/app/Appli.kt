package com.todomana.app

import android.app.Application
import android.content.res.Configuration

class Appli : Application() {
  override fun onCreate() { super.onCreate(); Langue.tag = Langue.find(this); Rappels.channels(this) }
  /** La langue du téléphone a changé pendant que Todo Mana était ouvert : les widgets et les notifications suivent. Les pages ouvertes se relancent, voir Ecran. */
  override fun onConfigurationChanged(newConfig: Configuration) { super.onConfigurationChanged(newConfig); relire() }
  fun relire() { val now = Langue.find(this); if (now == Langue.tag) return; Langue.tag = now; Rappels.channels(this); Suites.later { Widgets.draw(this) } }
}
