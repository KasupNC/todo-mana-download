/** Les e-mails du compte, en français, anglais et espagnol. Textes validés dans la conception ; les valeurs viennent du serveur. */
export type Lang = 'fr' | 'en' | 'es';
export type Mail = { email: string; lang: Lang } & ({ kind: 'inactif' | 'protection'; user: string; about: string; zone: string; erase_at: string } | { kind: 'reponse'; id: string; text: string; message: string });

const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES' };
const SIGN: Record<Lang, string> = {
  fr: 'Une question ? Écrivez à support@kasup.nc.\n\nL’équipe Kasup.nc', en: 'Any questions? Write to support@kasup.nc.\n\nThe Kasup.nc team', es: '¿Alguna pregunta? Escribe a support@kasup.nc.\n\nEl equipo de Kasup.nc',
};
const HELLO: Record<Lang, string> = { fr: 'Bonjour,', en: 'Hello,', es: 'Hola:' };

export function write(m: Mail): { subject: string; text: string } {
  let body: Record<Lang, [string, string[]]>;
  if (m.kind === 'reponse') {
    // Le début de son message suffit pour s'y retrouver, et il reste lisible dans l'e-mail.
    const asked = m.message.length > 400 ? m.message.slice(0, 400) + '…' : m.message;
    body = {
      fr: ['Réponse du support de Todo Mana', ['Vous nous avez écrit depuis le site de Todo Mana. Voici notre réponse :', m.text, `Votre message :\n${asked}`, 'Pour répondre, écrivez-nous à support@kasup.nc ou continuez l’échange sur le site.']],
      en: ['Reply from Todo Mana support', ['You wrote to us from the Todo Mana website. Here is our reply:', m.text, `Your message:\n${asked}`, 'To reply, write to support@kasup.nc or continue the conversation on the website.']],
      es: ['Respuesta del soporte de Todo Mana', ['Nos escribiste desde el sitio de Todo Mana. Esta es nuestra respuesta:', m.text, `Tu mensaje:\n${asked}`, 'Para responder, escribe a support@kasup.nc o continúa la conversación en el sitio.']],
    };
  } else if (m.kind === 'protection') {
    const at = new Intl.DateTimeFormat(LOCALE[m.lang], { timeZone: m.zone, dateStyle: 'long', timeStyle: 'short' }).format(new Date(m.about));
    body = {
      fr: ['Double authentification retirée de votre compte Todo Mana', [`À votre demande, notre équipe a retiré la double authentification de votre compte Todo Mana, le ${at}. Votre mot de passe suffit de nouveau pour vous connecter.`, 'Vous pouvez la réactiver avec votre nouveau téléphone, dans « Gestion du compte ».', 'Si vous n’avez rien demandé, changez votre mot de passe tout de suite et prévenez-nous.']],
      en: ['Two-factor authentication removed from your Todo Mana account', [`At your request, our team removed two-factor authentication from your Todo Mana account on ${at}. Your password is enough to sign in again.`, 'You can turn it back on with your new phone, in “Account management”.', 'If you didn’t ask for this, change your password right away and let us know.']],
      es: ['Autenticación en dos pasos retirada de tu cuenta de Todo Mana', [`A petición tuya, nuestro equipo retiró la autenticación en dos pasos de tu cuenta de Todo Mana el ${at}. Tu contraseña vuelve a bastar para iniciar sesión.`, 'Puedes volver a activarla con tu nuevo teléfono, en «Gestión de la cuenta».', 'Si no lo has pedido, cambia tu contraseña enseguida y avísanos.']],
    };
  } else {
    const gone = new Intl.DateTimeFormat(LOCALE[m.lang], { timeZone: m.zone, dateStyle: 'long' }).format(new Date(m.erase_at));
    body = {
      fr: [`Votre compte Todo Mana sera supprimé le ${gone}`, [`Votre compte Todo Mana ne s’est pas connecté depuis deux ans. Il sera supprimé le ${gone}, avec ce qu’il garde en ligne.`, 'Pour le garder, ouvrez Todo Mana et connectez-vous avant cette date. L’application et les données de vos appareils ne changent pas.']],
      en: [`Your Todo Mana account will be deleted on ${gone}`, [`Your Todo Mana account hasn’t been used for two years. It will be deleted on ${gone}, along with everything it keeps online.`, 'To keep it, open Todo Mana and sign in before that date. The app and the data on your devices don’t change.']],
      es: [`Tu cuenta de Todo Mana se eliminará el ${gone}`, [`Tu cuenta de Todo Mana no se ha usado desde hace dos años. Se eliminará el ${gone}, con todo lo que guarda en línea.`, 'Para conservarla, abre Todo Mana e inicia sesión antes de esa fecha. La aplicación y los datos de tus dispositivos no cambian.']],
    };
  }
  const [subject, parts] = body[m.lang];
  return { subject, text: [HELLO[m.lang], ...parts, SIGN[m.lang]].join('\n\n') };
}
/** Le code pour choisir un nouveau mot de passe, ou le lien qui confirme l'adresse d'un nouveau compte. */
export function access(kind: 'code' | 'lien', value: string, lang: Lang): { subject: string; text: string } {
  const t: Record<Lang, [string, string]> = kind === 'code' ? {
    fr: [`${value} : votre code Todo Mana`, `Voici votre code pour choisir un nouveau mot de passe dans Todo Mana :\n${value}\n\nIl est valable une heure. Ne le donnez à personne. Si vous ne l’avez pas demandé, ignorez cet e-mail : votre mot de passe ne change pas.`],
    en: [`${value}: your Todo Mana code`, `Here is your code to choose a new password in Todo Mana:\n${value}\n\nIt is valid for one hour. Don’t give it to anyone. If you didn’t ask for it, ignore this email: your password doesn’t change.`],
    es: [`${value}: tu código de Todo Mana`, `Este es tu código para elegir una nueva contraseña en Todo Mana:\n${value}\n\nEs válido durante una hora. No se lo des a nadie. Si no lo has pedido, ignora este correo: tu contraseña no cambia.`],
  } : {
    fr: ['Confirmez votre adresse pour Todo Mana', `Pour finir de créer votre compte Todo Mana, confirmez votre adresse en ouvrant ce lien :\n${value}\n\nRevenez ensuite dans Todo Mana et connectez-vous. Si vous n’avez pas créé ce compte, ignorez cet e-mail.`],
    en: ['Confirm your address for Todo Mana', `To finish creating your Todo Mana account, confirm your address by opening this link:\n${value}\n\nThen go back to Todo Mana and sign in. If you didn’t create this account, ignore this email.`],
    es: ['Confirma tu dirección para Todo Mana', `Para terminar de crear tu cuenta de Todo Mana, confirma tu dirección abriendo este enlace:\n${value}\n\nDespués vuelve a Todo Mana e inicia sesión. Si no has creado esta cuenta, ignora este correo.`],
  };
  return { subject: t[lang][0], text: [HELLO[lang], t[lang][1], SIGN[lang]].join('\n\n') };
}
export const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'en' || v === 'es';
/** Envoie un e-mail avec Resend. « key » : la même à chaque essai, Resend n'envoie alors qu'une fois, même si sa réponse s'est perdue. */
export async function post(from: string, to: string, m: { subject: string; text: string }, lang: Lang, key: string): Promise<void> {
  const r = await fetch((Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com') + '/emails', {
    method: 'POST', headers: { authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify({ from, to: [to], reply_to: 'support@kasup.nc', subject: m.subject, text: m.text, html: page(m.text, lang) }), signal: AbortSignal.timeout(15000),
  });
  // Même clé, texte différent : l'e-mail était déjà parti, avec une autre date.
  if (r.status === 409 && (await r.clone().text()).includes('invalid_idempotent_request')) console.warn('déjà envoyé');
  else if (!r.ok) throw new Error(`Resend ${r.status} ${(await r.text()).slice(0, 200)}`);
}
/** Le même texte, mis en page simplement, sans image ni suivi. */
export function page(text: string, lang: Lang): string {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><body style="margin:0;padding:24px;background:#F3F1F8"><div style="max-width:560px;margin:0 auto;padding:28px;border-radius:14px;background:#fff;color:#1E1A36;font:16px/1.55 system-ui,-apple-system,'Segoe UI',sans-serif"><p style="margin:0 0 18px;font-weight:700;color:#4B3FA8">Todo Mana</p>${safe.replace(/https?:\/\/[^\s]+[\w\/=-]/g, (u) => `<a href="${u}" style="color:#4B3FA8;word-break:break-all">${u}</a>`).replace(/^\d{8}$/gm, '<b style="font-size:28px;letter-spacing:5px">$&</b>').split('\n\n').map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`).join('')}</div></body></html>`;
}
