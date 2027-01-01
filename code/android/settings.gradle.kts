pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
  repositoriesMode.set(RepositoriesMode.PREFER_SETTINGS)
  repositories { google(); mavenCentral() }
}
rootProject.name = "todo-mana"
include(":app", ":capacitor-android")
// Capacitor vient de npm, comme les bibliothèques de l'interface.
project(":capacitor-android").projectDir = file("../node_modules/@capacitor/android/capacitor")
