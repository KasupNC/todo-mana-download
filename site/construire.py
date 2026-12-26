"""Fabrique les pages du site de Todo Mana dans public/. Lancer : python3 construire.py

Changer un texte ici, relancer, puis envoyer aussi public/ : Cloudflare publie ce dossier tel quel."""
import re, pathlib
ICI = pathlib.Path(__file__).parent; OUT = ICI / 'public'
SITE = 'https://todomana.kasup.nc'
TAILLE = '115 Mo'            # taille de l'installateur, à changer avec la version
MAJ = '26 décembre 2026'     # date des pages Confidentialité et Conditions
URL = {'Main': '/', 'Installation': '/installation', 'Confidentialite': '/confidentialite', 'Conditions': '/conditions', '404': '/404'}
INK, MUT = '#1E1A36', '#5A5573'
WRAP = 'box-sizing: border-box; width: 100%; max-width: 1280px; margin: 0 auto; padding-left: clamp(20px, 5vw, 64px); padding-right: clamp(20px, 5vw, 64px)'
H2 = 'margin: 0; font-size: clamp(30px, 3.6vw, 46px); line-height: 1.08; letter-spacing: -0.02em; font-weight: 800; text-wrap: balance'
P = 'margin: 0; font-size: 18px; line-height: 1.6; max-width: 56ch; text-wrap: pretty'
BTN = 'display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px; box-sizing: border-box; padding: 8px clamp(14px, 4vw, 26px); border-radius: 12px; font-size: clamp(16px, 4.4vw, 18px); font-weight: 700; text-decoration: none; text-align: center'

def nb(s):
    """Espaces insécables de la typographie française, hors balises."""
    def t(x):
        x = re.sub(r' ([:;!?»€%])', '\u00a0\\1', x); x = x.replace('« ', '«\u00a0')
        x = re.sub(r"\b(\w+-(?:la|le|les|vous|nous|fort))\b", r'<span style="white-space: nowrap">\1</span>', x)
        return re.sub(r'(\d) (Mo|jours|mois|bits|ans|appareils)', '\\1\u00a0\\2', x).replace("'", '’')
    return ''.join(p if p.startswith('<') else t(p) for p in re.split(r'(<[^>]+>)', s))

def ic(d, size=20, w=2): return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" style="flex: none"><path d="{d}"></path></svg>'
DOWN = 'M12 4v11M7 10.5l5 5 5-5M5 20h14'
def dl(bg=INK, fg='#FFFFFF', text='Télécharger pour Windows', url='/installation'): return f'<a class="b" href="{url}" style="{BTN}; background: {bg}; color: {fg}">{ic(DOWN, 22, 2.4)}{text}</a>'

def pin(color, title, body, style, pad=''):
    """Un pense-bête, dessiné comme dans l'application."""
    dots = ''.join(f'<circle cx="{x}" cy="{y}" r="1.5"></circle>' for x in (3, 9, 15) for y in (2, 8))
    return f'''<div style="position: relative; display: flex; flex-direction: column; background: {color}; color: {INK}; box-shadow: 0 14px 30px rgba(30,18,54,.26); border-radius: 4px; font-family: Kalam, 'Segoe Print', cursive; {style}">
<div style="display: flex; align-items: center; gap: 8px; height: 34px; flex: none; padding: 0 10px; background: rgba(30,26,54,.12)"><svg aria-hidden="true" width="18" height="10" fill="currentColor" style="flex: none">{dots}</svg><span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{ic('M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z', 15)}{ic('M6 6l12 12M18 6L6 18', 15)}</div>
<div style="padding: 10px 14px 20px; font-size: 17px; line-height: 1.4">{body}</div>
<svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" style="position: absolute; right: 0; bottom: 0"><path d="M20 0L0 20V4a4 4 0 0 1 4-4z" fill="rgba(30,26,54,.2)"></path></svg></div>'''
def case(txt, on=False):
    box = '<rect x="2" y="2" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"></rect>' + ('<path d="M6 10.2l2.8 2.8L14.200 7.400" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>' if on else '')
    return f'<div style="display: flex; gap: 9px; align-items: flex-start; padding: 3px 0"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" style="flex: none; margin-top: 3px">{box}</svg><span style="{"text-decoration: line-through; opacity: .8" if on else ""}">{txt}</span></div>'
def shot(k, alt, tot=False, sizes='(max-width: 900px) 92vw, 560px'):
    """Une capture de l'application, dans la taille qui convient à l'écran."""
    src = ', '.join(f'/images/{k}-{w}.webp {w}w' for w in (760, 1180, 2360))
    return f'<img src="/images/{k}-1180.webp" srcset="{src}" sizes="{sizes}" width="1180" height="760" {"fetchpriority=high" if tot else "loading=lazy decoding=async"} alt="{alt}" style="display: block; width: 100%; height: auto; border-radius: 12px; box-shadow: 0 0 0 1px rgba(30,26,54,.14), 0 26px 60px rgba(30,18,54,.22)">'

def head(cur=''):
    links = [('Main', 'Présentation'), ('Installation', 'Installation')] + [('Confidentialite', 'Confidentialité')]
    a = ''.join(f'<a class="n" href="{URL[f]}"{" aria-current=page" if f == cur else ""} style="display: inline-flex; align-items: center; min-height: 44px; color: {INK}; font-weight: 600; text-decoration: {"underline" if f == cur else "none"}; text-decoration-thickness: 3px; text-underline-offset: 7px">{n}</a>' for f, n in links)
    return f'''<header style="{WRAP}; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 28px; padding-top: 18px; padding-bottom: 14px">
<a class="n" href="/" style="display: inline-flex; align-items: center; gap: 10px; min-height: 44px; margin-right: auto; color: {INK}; text-decoration: none; font-size: 20px; font-weight: 800; letter-spacing: -0.01em"><img src="/images/logo.png" alt="" width="42" height="42" style="display: block; box-sizing: border-box; padding: 5px; border-radius: 10px; background: #FFFFFF">Todo Mana</a>
<nav aria-label="Pages du site" style="display: flex; flex-wrap: wrap; gap: 0 26px; font-size: 16px">{a}</nav></header>'''
def foot():
    L = [('Installation', 'Installation'), ('Confidentialite', 'Confidentialité'), ('Conditions', "Conditions d'utilisation")]
    a = ''.join(f'<a class="n" href="{URL[f]}" style="display: inline-flex; align-items: center; min-height: 44px; color: {INK}">{n}</a>' for f, n in L)
    return f'''<footer style="background: #EEECF4"><div style="{WRAP}; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px 48px; padding-top: 36px; padding-bottom: 40px; font-size: 16px">
<p style="margin: 0; color: {MUT}; line-height: 1.6; max-width: 44ch">Todo Mana est édité par l'équipe Kasup.nc.<br>Pour écrire : {MAIL}</p>
<nav aria-label="Informations" style="display: flex; flex-wrap: wrap; gap: 0 26px; max-width: 640px">{a}</nav></div></footer>'''
# « email_off » : sinon Cloudflare remplace l'adresse par un script, que nos règles de sécurité bloquent.
MAIL = f'<!--email_off--><a href="mailto:support@kasup.nc" style="color: {INK}; font-weight: 600">support@kasup.nc</a><!--/email_off-->'

def page(f, title, body, desc):
    url = SITE + URL[f]; nom = title if f == 'Main' else f'{title} - Todo Mana'
    html = f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{nb(nom)}</title>
<meta name="description" content="{nb(desc)}">
{'<meta name="robots" content="noindex">' if f == '404' else f'<link rel="canonical" href="{url}">'}
<meta property="og:type" content="website">
<meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Todo Mana">
<meta property="og:title" content="{nb(nom)}">
<meta property="og:description" content="{nb(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/images/partage.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FFD94A">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/polices/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<a class="saut" href="#contenu">Aller au contenu</a>
{nb(body)}
</body>
</html>
'''
    (OUT / ('index.html' if f == 'Main' else f'{URL[f][1:]}.html')).write_text(html)
ROOT = f'min-height: 100vh; background: #FFFFFF; color: {INK}; font-family: Figtree, \'Segoe UI\', system-ui, sans-serif; font-size: 17px; line-height: 1.55'

# ---------------------------------------------------------------- Accueil
desk = '''<svg aria-hidden="true" viewBox="0 0 1440 760" preserveAspectRatio="xMidYMax slice" style="position: absolute; inset: 0; width: 100%; height: 100%">
<circle cx="1180" cy="330" r="86" fill="#FFE9A8"></circle>
<path d="M0 470 C260 360 480 440 720 400 C960 350 1100 440 1440 330 V760 H0Z" fill="#E79C94" transform="translate(0 190)"></path>
<path d="M0 560 C300 470 560 590 840 510 C1080 440 1220 540 1440 470 V760 H0Z" fill="#B9718C" transform="translate(0 160)"></path>
<path d="M0 650 C240 580 600 670 900 600 C1140 540 1280 640 1440 580 V760 H0Z" fill="#7C4F82" transform="translate(0 110)"></path>
<path d="M0 716 C360 650 700 730 1020 670 C1200 640 1340 690 1440 664 V760 H0Z" fill="#473A6B" transform="translate(0 60)"></path></svg>'''
more = [('Listes et groupes', "Un émoji, une couleur et un fond pour chaque liste, et des groupes pour les ranger."),
        ('Échéances et répétitions', "Chaque jour, chaque semaine ou chaque mois : la tâche suivante se crée toute seule."),
        ('Rappels', "Une notification de Windows à l'heure choisie, répétée jusqu'à ce que vous l'arrêtiez si vous le voulez."),
        ('Notes', "Des textes libres, à relire ou à poser sur le bureau."),
        ('Clair ou sombre', "Le thème suit celui de Windows si vous le souhaitez. Douze couleurs principales au choix."),
        ('Sauvegarde', "Toutes vos données dans un seul fichier, à garder où vous voulez et à restaurer plus tard.")]
rows = ''.join(f'<div style="border-top: 2px solid {INK}; padding-top: 16px"><h3 style="margin: 0 0 6px; font-size: 21px; font-weight: 700; line-height: 1.25">{t}</h3><p style="margin: 0; color: {MUT}; font-size: 17px; line-height: 1.55; max-width: 38ch">{d}</p></div>' for t, d in more)
two = 'display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: clamp(32px, 5vw, 72px); align-items: center'
accueil = f'''<div style="{ROOT}">
<div style="position: relative; background: #FFD94A; overflow: hidden">
{head('Main')}
<main id="contenu" style="{WRAP}; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: clamp(36px, 4vw, 56px); align-items: center; padding-top: clamp(24px, 4vw, 52px); padding-bottom: 116px">
<div style="display: flex; flex-direction: column; align-items: flex-start; gap: 22px">
<h1 style="margin: 0; font-size: clamp(40px, 5vw, 64px); line-height: 1.02; letter-spacing: -0.03em; font-weight: 800; text-wrap: balance">Vos tâches, vos notes, et des pense-bêtes sur votre bureau</h1>
<p style="{P}; font-size: 20px; max-width: 40ch">Todo Mana est une application gratuite pour Windows. Elle marche sans compte et sans Internet : ce que vous écrivez reste sur votre ordinateur.</p>
{dl()}
<p style="margin: 0; font-size: 16px; line-height: 1.6">Gratuit, pour Windows 10 et 11 en 64 bits. Environ {TAILLE}.<br>L'application Android est en préparation.</p>
</div>
<div style="position: relative; padding-bottom: 46px">
{shot('jour', "La page « Ma journée » de Todo Mana, avec cinq tâches à faire et une tâche terminée", True)}
{pin('#93CCF7', 'Courses', case('Pain et citrons') + case('Tomates') + case('Café', True), 'position: absolute; right: clamp(8px, 4%, 40px); bottom: 0; width: 196px')}
</div></main>
<svg aria-hidden="true" width="96" height="96" viewBox="0 0 96 96" style="position: absolute; right: 0; bottom: 0; display: block"><path d="M96 0L0 96h96z" fill="#FFFFFF"></path><path d="M96 0H20A20 20 0 0 0 0 20V96z" fill="#D9A900"></path></svg>
</div>

<section style="{WRAP}; {two}; padding-top: clamp(72px, 8vw, 112px); padding-bottom: clamp(72px, 8vw, 112px)">
<div style="display: flex; flex-direction: column; gap: 18px">
<h2 style="{H2}">Une journée qui tient sur une page</h2>
<p style="{P}; color: {MUT}">« Ma journée » réunit les tâches que vous choisissez pour aujourd'hui, quelle que soit leur liste. Le lendemain, la page est de nouveau vide.</p>
<p style="{P}; color: {MUT}">Une tâche peut avoir des étapes, une échéance, un rappel et une note. Cochez-la : elle passe dans « Terminées ».</p>
</div>
{shot('detail', "Une tâche ouverte dans Todo Mana : ses étapes, son rappel, son échéance et sa liste")}
</section>

<section style="position: relative; overflow: hidden; background: #F7C9B6">{desk}
<div style="position: relative; {WRAP}; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: clamp(36px, 5vw, 64px); padding-top: clamp(64px, 7vw, 96px); padding-bottom: clamp(72px, 8vw, 112px)">
<div style="display: flex; flex-direction: column; gap: 18px; align-self: start">
<h2 style="{H2}">Le pense-bête reste sous vos yeux</h2>
<p style="{P}; max-width: 42ch">Posez une liste, une tâche, une note ou quelques mots sur le bureau de Windows. Choisissez sa couleur, déplacez-le, gardez-le au premier plan.</p>
<p style="{P}; max-width: 42ch">Cochez une ligne sur le pense-bête, et elle est cochée aussi dans l'application.</p>
</div>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr)); gap: 24px; align-items: start">
{pin('#FFD94A', 'Randonnée', case('Télécharger la carte', True) + case('Vérifier les chaussures') + case('Remplir la gourde') + case('Appeler le refuge'), '')}
{pin('#C9B6F5', 'Idées pour le jardin', 'Déplacer la menthe à l&#39;ombre.<br>Semer les radis fin mars.', 'margin-top: clamp(0px, 5vw, 56px)')}
{pin('#93DDBB', 'Association', case('Envoyer l&#39;affiche', True) + case('Réserver la salle'), '')}
{pin('#FFA08B', 'Notes', 'Rapporter le plat de Louise.', 'margin-top: 12px')}
</div></div></section>

<section style="{WRAP}; padding-top: clamp(72px, 8vw, 112px); padding-bottom: clamp(72px, 8vw, 112px)">
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 18px clamp(32px, 5vw, 72px); align-items: end; margin-bottom: 40px">
<h2 style="{H2}">Tout voir sur le tableau de bord</h2>
<p style="{P}; color: {MUT}">Mettez vos listes, vos notes et vos échéances côte à côte. Vous choisissez les modules à afficher et leur place.</p></div>
{shot('tableau', "Le tableau de bord de Todo Mana, avec les modules Ma journée, Planifié, Tâches, Courses, Vide-grenier et Randonnée", sizes='(max-width: 1280px) 92vw, 1152px')}
</section>

<section style="{WRAP}; padding-bottom: clamp(72px, 8vw, 112px)">
<h2 style="{H2}; margin-bottom: 36px">Et pour le reste</h2>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 36px 40px">{rows}</div></section>

<section style="background: #BFECD7"><div style="{WRAP}; {two}; align-items: start; padding-top: clamp(64px, 7vw, 96px); padding-bottom: clamp(64px, 7vw, 96px)">
<h2 style="{H2}">Ce que vous écrivez reste chez vous</h2>
<div style="display: flex; flex-direction: column; gap: 16px">
<p style="{P}">Vos tâches, vos notes et vos pense-bêtes sont enregistrés sur votre ordinateur. Il n'y a ni compte à créer, ni publicité, ni mesure de votre activité.</p>
<p style="{P}">N'y écrivez pas de mots de passe : Todo Mana n'est pas un coffre-fort. Un gestionnaire de mots de passe est fait pour cela.</p>
<p style="{P}"><a class="n" href="/confidentialite" style="display: inline-flex; align-items: center; min-height: 44px; color: {INK}; font-weight: 700">Lire la page Confidentialité</a></p></div></div></section>

<section style="background: {INK}; color: #FFFFFF"><div style="{WRAP}; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 28px 48px; padding-top: clamp(56px, 6vw, 84px); padding-bottom: clamp(56px, 6vw, 84px)">
<div style="display: flex; flex-direction: column; gap: 12px; flex: 1 1 380px"><h2 style="{H2}">Prêt à l'essayer ?</h2><p style="{P}; color: #D9D4EA">L'installation est expliquée pas à pas, avec le message que Windows affiche au début.</p></div>
{dl('#FFD94A', INK)}</div></section>
{foot()}
</div>'''
page('Main', 'Todo Mana : tâches, notes et pense-bêtes pour Windows', accueil, 'Une application gratuite pour Windows : vos tâches, vos notes et des pense-bêtes sur le bureau. Sans compte, et vos données restent sur votre ordinateur.')

# ---------------------------------------------------------------- Pages de texte
def texte(f, title, lead, blocs, desc, color='#FFD94A'):
    s = ''.join(f'<section style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 10px 48px; border-top: 2px solid {INK}; padding-top: 22px"><h2 style="margin: 0; font-size: 24px; line-height: 1.25; font-weight: 700; text-wrap: balance">{t}</h2><div style="display: flex; flex-direction: column; gap: 12px; grid-column: span 1; font-size: 17px; line-height: 1.65">{"".join(f"<p style=&#39;x&#39;>{q}</p>".replace("<p style=&#39;x&#39;>", "<p style=\"margin: 0; max-width: 62ch; text-wrap: pretty\">") for q in ps)}</div></section>' for t, ps in blocs)
    page(f, title, f'''<div style="{ROOT}">
<div style="background: {color}">{head(f)}
<div style="{WRAP}; padding-top: clamp(28px, 4vw, 52px); padding-bottom: clamp(40px, 5vw, 64px)"><h1 style="margin: 0 0 16px; font-size: clamp(38px, 4.6vw, 58px); line-height: 1.04; letter-spacing: -0.03em; font-weight: 800; text-wrap: balance">{title}</h1><p style="{P}; font-size: 20px">{lead}</p></div></div>
<main id="contenu" style="{WRAP}; display: flex; flex-direction: column; gap: 40px; padding-top: 56px; padding-bottom: 88px">{s}</main>
{foot()}</div>''', desc)

windows = f'''<div role="img" aria-label="Dessin du message de Windows : le lien Informations complémentaires est entouré, puis le bouton Exécuter quand même" style="display: flex; flex-wrap: wrap; gap: 16px">
<div style="flex: 1 1 250px; background: #0B5CAD; color: #FFFFFF; padding: 20px; border-radius: 6px; font-size: 15px; line-height: 1.5; min-height: 200px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px"><strong style="font-size: 19px; line-height: 1.25; font-weight: 600">Windows a protégé votre ordinateur</strong><span>Microsoft Defender SmartScreen a empêché le démarrage d'une application non reconnue.</span><span style="align-self: flex-start; text-decoration: underline; padding: 4px 8px; margin-left: -8px; border: 3px solid #FFD94A; border-radius: 6px">Informations complémentaires</span></div>
<div style="flex: 1 1 250px; background: #0B5CAD; color: #FFFFFF; padding: 20px; border-radius: 6px; font-size: 15px; line-height: 1.5; min-height: 200px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px"><strong style="font-size: 19px; line-height: 1.25; font-weight: 600">Windows a protégé votre ordinateur</strong><span>Application : Todo-Mana-Installation.exe<br>Éditeur : Éditeur inconnu</span><span style="margin-top: auto; align-self: flex-end; background: #FFFFFF; color: {INK}; padding: 8px 14px; border-radius: 4px; outline: 3px solid #FFD94A; outline-offset: 2px">Exécuter quand même</span></div></div>'''
par = lambda q: f'<p style="margin: 0; max-width: 60ch; font-size: 18px; line-height: 1.6; text-wrap: pretty">{q}</p>'
steps = [('Télécharger le fichier', dl(url='/telecharger') + par(f"Le fichier s'appelle « Todo-Mana-Installation », suivi du numéro de version, et pèse environ {TAILLE}. Si votre navigateur signale un fichier peu téléchargé, choisissez de le conserver.")),
         ("Répondre à l'avertissement de Windows", par("Ouvrez le fichier. Windows affiche ce message pour les programmes qu'il ne connaît pas encore. Cliquez sur « Informations complémentaires », puis sur « Exécuter quand même ».") + windows + par("Faites-le seulement si le fichier vient de ce site.") + par("<strong>Windows bloque le fichier sans proposer de continuer ?</strong> Le « Contrôle intelligent des applications » de Windows 11 est actif sur votre PC. Il refuse les programmes qui ne sont pas signés, sans exception possible. Nous vous déconseillons de couper cette protection seulement pour Todo Mana.")),
         ("Choisir pour qui l'installer", par("« Pour moi uniquement » suffit le plus souvent, et ne demande aucun mot de passe. « Pour tous les utilisateurs de ce PC » demande l'accord d'un administrateur. Chaque personne garde ses propres tâches.")),
         ("Ouvrir Todo Mana", par("Écrivez votre première tâche en bas de « Ma journée », puis appuyez sur Entrée. Quand vous fermez la fenêtre, l'application reste près de l'horloge pour que vos rappels arrivent à l'heure."))]
ol = ''.join(f'<li style="display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 0 clamp(14px, 2.5vw, 32px)"><span aria-hidden="true" style="display: grid; place-items: center; width: 52px; height: 52px; background: #FFD94A; border-radius: 4px; font-family: Kalam, \'Segoe Print\', cursive; font-size: 28px; font-weight: 700; line-height: 1; padding-top: 5px; box-sizing: border-box">{i}</span><div style="display: flex; flex-direction: column; align-items: flex-start; gap: 16px; min-width: 0"><h2 style="margin: 8px 0 0; font-size: clamp(24px, 2.4vw, 30px); line-height: 1.2; font-weight: 700; letter-spacing: -0.01em">{t}</h2>{b}</div></li>' for i, (t, b) in enumerate(steps, 1))
after = [('Se mettre à jour', "Todo Mana télécharge les nouvelles versions et vous prévient quand il n'y a plus qu'à installer. Vous préférez le faire vous-même ? Choisissez « Manuelle » dans « Paramètres »."),
         ('Désinstaller', "Dans Windows, ouvrez « Applications installées », puis « Todo Mana ». On vous demande si vous voulez garder vos tâches ou les effacer."),
         ('Changer de PC', "Dans l'application, ouvrez « Sauvegarder » et gardez le fichier. Sur l'autre PC, la même page permet de le restaurer.")]
page('Installation', 'Installer Todo Mana', f'''<div style="{ROOT}">
<div style="background: #C2E2FA">{head('Installation')}
<div style="{WRAP}; padding-top: clamp(28px, 4vw, 52px); padding-bottom: clamp(40px, 5vw, 64px)"><h1 style="margin: 0 0 16px; font-size: clamp(38px, 4.6vw, 58px); line-height: 1.04; letter-spacing: -0.03em; font-weight: 800">Installer Todo Mana</h1><p style="{P}; font-size: 20px">Il faut un ordinateur avec Windows 10 ou 11, en 64 bits. Vous êtes sur un téléphone ? Ouvrez cette page depuis votre ordinateur.</p></div></div>
<main id="contenu" style="{WRAP}; padding-top: 64px; padding-bottom: 88px">
<ol style="list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 56px; max-width: 860px">{ol}</ol>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 36px 40px; margin-top: 80px">{''.join(f'<section style="border-top: 2px solid {INK}; padding-top: 16px"><h2 style="margin: 0 0 6px; font-size: 21px; font-weight: 700; line-height: 1.25">{t}</h2><p style="margin: 0; color: {MUT}; font-size: 17px; line-height: 1.55">{d}</p></section>' for t, d in after)}</div>
</main>{foot()}</div>''', "Télécharger et installer Todo Mana sur Windows 10 ou 11, avec l'explication du message que Windows affiche au début.")

texte('Confidentialite', 'Confidentialité', "Ce que Todo Mana garde, où, et ce qui sort de votre ordinateur.", [
    ('Sur votre ordinateur', ["Vos tâches, vos notes, vos pense-bêtes, vos fichiers joints et vos réglages sont enregistrés sur votre ordinateur, dans votre dossier utilisateur. Nous ne les recevons pas et nous ne pouvons pas les lire.", "Ces données ne sont pas chiffrées par Todo Mana : une personne qui utilise votre session Windows peut les ouvrir. N'y écrivez ni mot de passe, ni code de carte."]),
    ('Les mises à jour', ["Todo Mana demande à GitHub, où l'application est déposée, s'il existe une nouvelle version. GitHub voit alors votre adresse Internet, comme pour la visite de n'importe quel site. Rien de ce que vous écrivez n'est envoyé."]),
    ('Le support technique', ["Si vous nous écrivez depuis l'application, nous recevons votre message, la partie de l'application concernée, l'appareil et la version de Todo Mana. Votre adresse e-mail est facultative et sert seulement à vous répondre.", "Pour éviter les envois en masse, nous gardons aussi une empreinte de votre adresse Internet, et non l'adresse elle-même. Cette empreinte change chaque jour.", "Ces messages sont enregistrés chez Supabase, à Paris. Ils sont effacés 12 mois après le dernier message de l'échange. Si nous supprimons un échange avant, un avis vous le dit dans l'application."]),
    ('Ce site', ["Ce site n'utilise pas de cookie et ne mesure pas votre visite.", "Il est hébergé par Cloudflare, qui reçoit votre adresse Internet pour vous envoyer les pages et protéger le site. Le fichier d'installation est téléchargé depuis GitHub, qui la reçoit aussi."]),
    ('Vos droits', [f"Vous pouvez demander à voir, à corriger ou à faire effacer les messages que vous nous avez envoyés. Écrivez-nous depuis le support technique de l'application, ou à {MAIL}. Vous pouvez aussi vous adresser à la CNIL."]),
    ('Responsable', [f"Todo Mana est édité par l'équipe Kasup.nc. Page mise à jour le {MAJ}."])], "Ce que Todo Mana et son site gardent, où, et ce qui sort de votre ordinateur.", '#BFECD7')

texte('Conditions', "Conditions d'utilisation", "Les règles pour utiliser l'application gratuite, en peu de mots.", [
    ("L'application", ["Todo Mana est gratuit, chez vous comme au travail. Vous pouvez l'installer sur autant d'ordinateurs que vous le souhaitez.", "Vous ne pouvez pas la revendre, la modifier pour la redistribuer, ni la proposer sous un autre nom."]),
    ('Vos données', ["Ce que vous écrivez vous appartient. Comme tout reste sur votre ordinateur, c'est à vous d'en faire des sauvegardes, depuis la page « Sauvegarder »."]),
    ('Ce que nous ne pouvons pas promettre', ["Nous corrigeons les défauts qui nous sont signalés, mais l'application est fournie en l'état. Ne comptez pas sur elle seule pour un rappel dont dépend votre santé ou votre sécurité.", "Dans les limites prévues par la loi, nous ne sommes pas responsables d'une perte de données ou d'un rappel manqué."]),
    ('Le support technique', ["Écrivez-nous depuis l'application. Nous lisons chaque message et répondons dès que possible, sans délai garanti."]),
    ('Les changements', ["Si ces conditions changent, la nouvelle version est publiée sur cette page avec sa date."]),
    ('Droit applicable', ["Ces conditions suivent le droit applicable en Nouvelle-Calédonie. Elles ne retirent aucune des protections que la loi de votre pays vous donne."]),
    ('Mentions légales', [f"Todo Mana et ce site sont édités par l'équipe Kasup.nc. Pour nous écrire : {MAIL}.", "Le site est hébergé par Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis, téléphone +1 650 319 8930.", f"Page mise à jour le {MAJ}."])], "Les règles pour utiliser Todo Mana, l'application gratuite pour Windows.")

# ---------------------------------------------------------------- Page introuvable, plan du site
page('404', 'Page introuvable', f'''<div style="{ROOT}; display: flex; flex-direction: column">
<div style="flex: 1; background: #FFD94A">{head()}
<main id="contenu" style="{WRAP}; display: flex; flex-direction: column; align-items: flex-start; gap: 22px; padding-top: clamp(28px, 6vw, 88px); padding-bottom: 88px"><h1 style="margin: 0; font-size: clamp(38px, 4.6vw, 58px); line-height: 1.04; letter-spacing: -0.03em; font-weight: 800">Cette page n'existe pas</h1><p style="{P}; font-size: 20px">L'adresse a peut-être changé. La présentation de Todo Mana et le téléchargement sont toujours là.</p><a class="b" href="/" style="{BTN}; background: {INK}; color: #FFFFFF">Revenir à l'accueil</a></main></div>
{foot()}</div>''', 'Cette page du site de Todo Mana est introuvable.')
(OUT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'<url><loc>{SITE}{u}</loc></url>\n' for f, u in URL.items() if f != '404') + '</urlset>\n')
(OUT / 'robots.txt').write_text(f'User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n')
for f in sorted(OUT.glob('*.html')): print(f.name, len(f.read_text()))
