// Tout le site est fait de fichiers, sauf /telecharger : cette adresse mène toujours au dernier installateur publié sur GitHub.
const DERNIERE = 'https://github.com/KasupNC/todo-mana-download/releases/latest';

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/telecharger') return env.ASSETS.fetch(request);
    let cible = DERNIERE; // Si le nom du fichier est introuvable, la page des versions de GitHub.
    try {
      const r = await fetch(`${DERNIERE}/download/latest.yml`, { cf: { cacheTtlByStatus: { '200-299': 300, '300-599': 0 } } });
      const nom = r.ok && /^path:\s*(Todo-Mana-Installation-[\d.]+\.exe)\s*$/m.exec(await r.text())?.[1];
      if (nom) cible = `${DERNIERE}/download/${nom}`;
    } catch {}
    return new Response(null, { status: 302, headers: { Location: cible, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  },
};
