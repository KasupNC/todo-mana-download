import groovy.json.JsonSlurper
import java.util.Properties

plugins { id("com.android.application") }

/** Numéro affiché : le premier titre de NOTES-ANDROID.md, par exemple « ## 0.4.9.1 (2026-12-26) ». */
val shown = Regex("""^## (\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?""", RegexOption.MULTILINE)
  .find(providers.fileContents(rootProject.layout.projectDirectory.file("../NOTES-ANDROID.md")).asText.get())!!
/** Combientième fichier de cette version, et son jour : « 3 2027-01-01 ». À augmenter à chaque fichier donné à essayer, et à remettre à 1 pour une nouvelle version. Sans cela, deux fichiers 0.5 ne se distinguent pas, et Android laisse remettre l'ancien. */
val (made, madeOn) = Regex("""(\d{1,3}) (\d{4}-\d{2}-\d{2})""").matchEntire(providers.fileContents(rootProject.layout.projectDirectory.file("fabrication.txt")).asText.get().trim())!!.destructured
fun part(i: Int) = shown.groupValues[i].ifEmpty { "0" }.toInt()
/** 0.5.1.4, fabrication 2 : 5 104 002. Android n'installe qu'un numéro plus grand que le précédent, et l'application cherche de même ses versions d'essai. */
val code = (part(1) * 100 + part(2)) * 1_000_000 + part(3) * 100_000 + part(4) * 1000 + made.toInt()
check(part(2) < 100 && part(3) < 10 && part(4) < 100) { "Numéro trop grand pour Android : ${shown.value}" }

/** Le dépôt privé de nos versions d'essai et ses branches. Absent du code publié : voir scripts/essai.mjs. */
val trial = providers.fileContents(rootProject.layout.projectDirectory.file("../prive/essai.json")).asText.orNull?.let { JsonSlurper().parseText(it) as Map<*, *> } ?: mapOf("depot" to "")

/** Clés de signature : un fichier à part, jamais dans le dépôt. Voir android/LISEZMOI.md. */
val signing = providers.environmentVariable("TODO_MANA_SIGNATURE").orNull?.let { path -> Properties().apply { file(path).reader().use { load(it) } } to file(path).parentFile }

android {
  namespace = "com.todomana.app"
  compileSdk { version = release(37) { minorApiLevel = 0 } }
  defaultConfig {
    applicationId = "com.todomana.app"
    minSdk = 26
    targetSdk = 36
    versionName = shown.value.removePrefix("## ")
    versionCode = code
    buildConfigField("int", "MADE", made)
    buildConfigField("String", "MADE_ON", "\"$madeOn\"")
  }
  buildFeatures { buildConfig = true }
  // La version d'essai et la version publique peuvent être installées ensemble : elles ne partagent aucune donnée.
  flavorDimensions += "canal"
  productFlavors {
    // DEPOT et BRANCHES : le dépôt privé où la version d'essai lit ses mises à jour. La version publique n'en connaît pas le nom.
    create("essai") { dimension = "canal"; applicationIdSuffix = ".essai"; resValue("string", "app_name", "Todo Mana Essai"); buildConfigField("String", "DEPOT", "\"${trial["depot"]}\""); buildConfigField("String", "BRANCHES", "\"${trial["branches"] ?: "main"}\"") }
    create("publique") { dimension = "canal"; resValue("string", "app_name", "Todo Mana"); buildConfigField("String", "DEPOT", "\"\""); buildConfigField("String", "BRANCHES", "\"\"") }
  }
  buildFeatures { resValues = true }
  signingConfigs {
    signing?.let { (p, dir) ->
      create("livraison") { storeFile = File(dir, p.getProperty("storeFile")); storePassword = p.getProperty("storePassword"); keyAlias = p.getProperty("keyAlias"); keyPassword = p.getProperty("keyPassword") }
    }
  }
  buildTypes {
    release {
      isMinifyEnabled = false
      signingConfig = signingConfigs.findByName("livraison")
    }
  }
  compileOptions { sourceCompatibility = JavaVersion.VERSION_21; targetCompatibility = JavaVersion.VERSION_21 }
  // Interface et schéma de la base, fabriqués par « node scripts/android.mjs ».
  sourceSets.getByName("main").assets.directories.add("../../dist-android/assets")
  testOptions { unitTests { isIncludeAndroidResources = true; all { it.maxParallelForks = 2 } } }
  lint { checkReleaseBuilds = false }
}

/** La version publique ne doit jamais emporter l'adresse du serveur d'essai ni le paiement de test. */
listOf("Essai" to "essai", "Publique" to "publique").forEach { (flavor, wanted) ->
  val made = rootProject.layout.projectDirectory.file("../dist-android/canal.txt").asFile
  tasks.matching { it.name.startsWith("merge$flavor") && it.name.endsWith("Assets") && "UnitTest" !in it.name }.configureEach {
    doFirst { check(made.exists() && made.readText() == wanted) { "Interface fabriquée pour un autre canal : lancez « node scripts/android.mjs${if (wanted == "publique") " --public" else ""} »." } }
  }
}

dependencies {
  implementation(project(":capacitor-android"))
  implementation("androidx.appcompat:appcompat:1.8.0")
  implementation("androidx.activity:activity-ktx:1.13.0")
  implementation("androidx.core:core-ktx:1.19.1")
  implementation("androidx.core:core-splashscreen:1.2.0")
  implementation("androidx.core:core-remoteviews:1.1.0")
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.robolectric:robolectric:4.18.1")
  testImplementation("androidx.test:core:1.7.0")
}
