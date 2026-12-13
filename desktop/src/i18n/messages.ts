/** User-facing texts. Short, friendly, no technical words. */
export type Lang = 'pl' | 'en' | 'de';

export const SUPPORTED: Lang[] = ['pl', 'en', 'de'];

const M = {
  stage_prepare: { pl: 'Przygotowuję materiały…', en: 'Preparing your materials…', de: 'Ich bereite die Materialien vor…' },
  stage_setup: {
    pl: 'Przygotowuję program do tworzenia filmów (tylko za pierwszym razem, ok. 1–2 minuty)…',
    en: 'Getting the video tools ready (first time only, about 1–2 minutes)…',
    de: 'Ich richte die Videowerkzeuge ein (nur beim ersten Mal, ca. 1–2 Minuten)…',
  },
  stage_website: { pl: 'Przeglądam stronę internetową…', en: 'Looking at the website…', de: 'Ich sehe mir die Website an…' },
  stage_compose: { pl: 'Układam sceny i animacje…', en: 'Arranging scenes and animations…', de: 'Ich ordne Szenen und Animationen an…' },
  stage_render: { pl: 'Tworzę rolkę…', en: 'Creating your reel…', de: 'Ich erstelle dein Reel…' },
  stage_render_late: { pl: 'Dodaję animacje i napisy…', en: 'Adding animations and captions…', de: 'Ich füge Animationen und Untertitel hinzu…' },
  stage_finish: { pl: 'Generuję gotowy film…', en: 'Finishing the video…', de: 'Ich stelle das fertige Video fertig…' },
  stage_check: { pl: 'Sprawdzam jakość filmu…', en: 'Checking the video quality…', de: 'Ich prüfe die Videoqualität…' },
  stage_retry: { pl: 'Coś poszło nie tak – próbuję jeszcze raz…', en: 'Something went wrong – trying again…', de: 'Etwas ist schiefgelaufen – ich versuche es erneut…' },
  done: { pl: 'Gotowe! Twoja rolka jest gotowa.', en: 'Done! Your reel is ready.', de: 'Fertig! Dein Reel ist bereit.' },
  saved: { pl: 'Zapisano film.', en: 'Video saved.', de: 'Video gespeichert.' },
  copied: { pl: 'Skopiowano do schowka.', en: 'Copied to the clipboard.', de: 'In die Zwischenablage kopiert.' },
  // Errors: short explanation + one suggested action.
  err_no_assets: {
    pl: 'Nie mam jeszcze żadnych zdjęć ani filmów. Kliknij „Dodaj zdjęcia” albo podaj adres strony internetowej.',
    en: 'I don’t have any photos or videos yet. Click “Add photos” or give me a website address.',
    de: 'Ich habe noch keine Fotos oder Videos. Klicke auf „Fotos hinzufügen“ oder nenne mir eine Website-Adresse.',
  },
  err_unreadable_file: {
    pl: 'Nie udało się otworzyć pliku „{name}”. Zapisz go jako JPG lub PNG i dodaj ponownie.',
    en: 'I couldn’t open “{name}”. Save it as JPG or PNG and add it again.',
    de: '„{name}“ konnte nicht geöffnet werden. Speichere es als JPG oder PNG und füge es erneut hinzu.',
  },
  err_website: {
    pl: 'Nie udało się otworzyć strony {url}. Sprawdź adres albo dodaj zdjęcia z dysku.',
    en: 'I couldn’t open {url}. Check the address or add photos from your computer.',
    de: '{url} konnte nicht geöffnet werden. Prüfe die Adresse oder füge Fotos von deinem Computer hinzu.',
  },
  err_download: {
    pl: 'Nie udało się pobrać potrzebnych składników. Sprawdź połączenie z internetem i spróbuj ponownie.',
    en: 'I couldn’t download a required component. Check your internet connection and try again.',
    de: 'Eine benötigte Komponente konnte nicht geladen werden. Prüfe deine Internetverbindung und versuche es erneut.',
  },
  err_render: {
    pl: 'Nie udało się utworzyć filmu. Spróbuj ponownie – jeśli problem wróci, napisz „spróbuj z mniejszą liczbą zdjęć”.',
    en: 'I couldn’t create the video. Please try again – if it happens again, say “try with fewer photos”.',
    de: 'Das Video konnte nicht erstellt werden. Versuche es erneut – falls es wieder passiert, sage „versuche es mit weniger Fotos“.',
  },
  err_disk: {
    pl: 'Na dysku brakuje miejsca. Zwolnij trochę miejsca i spróbuj ponownie.',
    en: 'Your disk is full. Free up some space and try again.',
    de: 'Der Speicherplatz ist voll. Gib etwas Speicher frei und versuche es erneut.',
  },
  err_unknown_reel: {
    pl: 'Nie znalazłem tej rolki. Poproś o utworzenie nowej.',
    en: 'I couldn’t find that reel. Ask me to create a new one.',
    de: 'Dieses Reel wurde nicht gefunden. Bitte mich, ein neues zu erstellen.',
  },
  note_heic: {
    pl: 'Zdjęcia z iPhone’a w formacie HEIC: na iPhonie wybierz Ustawienia → Aparat → Formaty → „Najbardziej zgodne” albo wyślij zdjęcia jako JPG.',
    en: 'iPhone HEIC photos: on the iPhone choose Settings → Camera → Formats → “Most Compatible”, or share the photos as JPG.',
    de: 'iPhone-HEIC-Fotos: Wähle auf dem iPhone Einstellungen → Kamera → Formate → „Maximale Kompatibilität“ oder teile die Fotos als JPG.',
  },
  ui_result_in_chat: {
    pl: 'Film powstaje – gdy będzie gotowy, Claude da znać w rozmowie i otworzy go w odtwarzaczu.',
    en: 'The video is being made – Claude will tell you in the chat when it is ready and open it in your player.',
    de: 'Das Video wird erstellt – Claude meldet sich im Chat, sobald es fertig ist, und öffnet es im Player.',
  },
  ui_add_folder: { pl: 'Wybierz folder ze zdjęciami i filmami', en: 'Choose a folder with photos and videos', de: 'Ordner mit Fotos und Videos wählen' },
  ui_add_photos: { pl: 'Dodaj zdjęcia lub filmy', en: 'Add photos or videos', de: 'Fotos oder Videos hinzufügen' },
  ui_save: { pl: 'Zapisz film', en: 'Save video', de: 'Video speichern' },
  ui_open: { pl: 'Odtwórz w odtwarzaczu', en: 'Play in video player', de: 'Im Videoplayer abspielen' },
  ui_show_folder: { pl: 'Pokaż w folderze', en: 'Show in folder', de: 'Im Ordner zeigen' },
  ui_copy: { pl: 'Kopiuj', en: 'Copy', de: 'Kopieren' },
  ui_change_placeholder: { pl: 'Co zmienić? np. „Zrób krótszą rolkę”', en: 'What should change? e.g. “Make it shorter”', de: 'Was soll ich ändern? z. B. „Mach es kürzer“' },
  ui_change_send: { pl: 'Zmień', en: 'Change', de: 'Ändern' },
  ui_facebook: { pl: 'Opis na Facebooka', en: 'Facebook description', de: 'Facebook-Beschreibung' },
  ui_instagram: { pl: 'Opis na Instagrama', en: 'Instagram description', de: 'Instagram-Beschreibung' },
  ui_selected: { pl: 'Wybrane materiały', en: 'Selected materials', de: 'Ausgewählte Materialien' },
  ui_ai_footage: {
    pl: 'Film złożony z Twoich materiałów (bez obrazów generowanych przez AI).',
    en: 'Video assembled from your own materials (no AI-generated footage).',
    de: 'Video aus deinen eigenen Materialien (kein KI-generiertes Bildmaterial).',
  },
} as const;

export type MessageKey = keyof typeof M;

export function t(key: MessageKey, lang: string, vars: Record<string, string> = {}): string {
  const l = (SUPPORTED.includes(lang as Lang) ? lang : 'en') as Lang;
  let s: string = M[key][l];
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function allMessages(lang: string): Record<MessageKey, string> {
  const out = {} as Record<MessageKey, string>;
  for (const k of Object.keys(M) as MessageKey[]) out[k] = t(k, lang);
  return out;
}
