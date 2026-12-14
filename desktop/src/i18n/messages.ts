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
  ui_notes: { pl: 'Uwagi', en: 'Notes', de: 'Hinweise' },

  // Job states (one authoritative state; the text never contradicts it).
  state_idle: { pl: 'Czekam na rozpoczęcie…', en: 'Waiting to start…', de: 'Warte auf den Start…' },
  state_validating: { pl: 'Sprawdzam materiały…', en: 'Checking your materials…', de: 'Ich prüfe die Materialien…' },
  state_rendering: { pl: 'Trwa tworzenie rolki.', en: 'Creating your reel.', de: 'Dein Reel wird erstellt.' },
  state_recovering: {
    pl: 'Wykryto problem z jednym z materiałów. Trwa automatyczne dostosowanie.',
    en: 'A problem with one of the materials was found. Adjusting automatically.',
    de: 'Bei einem Material gab es ein Problem. Es wird automatisch angepasst.',
  },
  state_verifying: { pl: 'Sprawdzam jakość filmu…', en: 'Checking the video quality…', de: 'Ich prüfe die Videoqualität…' },
  state_completed_warnings: {
    pl: 'Rolka została utworzona. Niektóre materiały zostały pominięte lub automatycznie dostosowane.',
    en: 'Your reel was created. Some materials were skipped or adjusted automatically.',
    de: 'Dein Reel wurde erstellt. Einige Materialien wurden ausgelassen oder automatisch angepasst.',
  },
  state_failed: { pl: 'Nie udało się utworzyć rolki.', en: 'The reel could not be created.', de: 'Das Reel konnte nicht erstellt werden.' },
  state_cancelled: { pl: 'Tworzenie rolki zostało anulowane.', en: 'Creating the reel was cancelled.', de: 'Die Erstellung des Reels wurde abgebrochen.' },

  // Non-blocking issues (warnings / information) and automatic corrections.
  issue_media_skipped: { pl: 'Pominięto materiał „{name}” – nie da się go użyć.', en: '“{name}” was skipped – it cannot be used.', de: '„{name}“ wurde ausgelassen – es kann nicht verwendet werden.' },
  issue_logo_unusable: { pl: 'Nie udało się użyć wskazanego logo – rolka ma tylko nazwę i kolory firmy.', en: 'The chosen logo could not be used – the reel shows the company name and colours only.', de: 'Das gewählte Logo konnte nicht verwendet werden – das Reel zeigt nur Firmenname und Farben.' },
  issue_no_logo: { pl: 'Nie dodano logo firmy.', en: 'No company logo was added.', de: 'Es wurde kein Firmenlogo hinzugefügt.' },
  issue_no_brand: { pl: 'Kolory dobrano automatycznie na podstawie zdjęć.', en: 'Colours were chosen automatically from the photos.', de: 'Die Farben wurden automatisch aus den Fotos gewählt.' },
  issue_music_unavailable: { pl: 'Wbudowana muzyka jest niedostępna – rolka nie ma muzyki.', en: 'The built-in music is unavailable – the reel has no music.', de: 'Die integrierte Musik ist nicht verfügbar – das Reel hat keine Musik.' },
  issue_voice_unavailable: { pl: 'Na tym komputerze nie ma głosu lektora w tym języku – rolka nie ma narracji.', en: 'No narrator voice for this language is installed – the reel has no narration.', de: 'Für diese Sprache ist keine Sprecherstimme installiert – das Reel hat keine Sprecherstimme.' },
  issue_voice_failed: { pl: 'Nie udało się nagrać narracji – rolka nie ma lektora.', en: 'The narration could not be recorded – the reel has no narrator.', de: 'Die Sprecherstimme konnte nicht erzeugt werden – das Reel hat keine Sprecherstimme.' },
  issue_render_retried: { pl: 'Tworzenie filmu wymagało ponownej próby – udało się za drugim razem.', en: 'Creating the video needed a second attempt, which succeeded.', de: 'Die Erstellung brauchte einen zweiten Versuch, der erfolgreich war.' },
  issue_preview_unavailable: { pl: 'Podgląd w rozmowie jest niedostępny – użyj „Odtwórz w odtwarzaczu”.', en: 'The preview in the chat is unavailable – use “Play in video player”.', de: 'Die Vorschau im Chat ist nicht verfügbar – nutze „Im Videoplayer abspielen“.' },
  corr_text_smaller: { pl: 'Zmniejszono napisy, aby zmieściły się na ekranie.', en: 'Captions were made smaller to fit the screen.', de: 'Die Texte wurden verkleinert, damit sie auf den Bildschirm passen.' },
  corr_video_converted: { pl: 'Film „{name}” został automatycznie przekonwertowany (obrót, format lub jasność).', en: '“{name}” was converted automatically (rotation, format or brightness).', de: '„{name}“ wurde automatisch umgewandelt (Drehung, Format oder Helligkeit).' },
  corr_image_resized: { pl: 'Zdjęcie „{name}” zostało automatycznie zmniejszone.', en: '“{name}” was resized automatically.', de: '„{name}“ wurde automatisch verkleinert.' },
  corr_image_converted: { pl: 'Zdjęcie „{name}” zostało automatycznie zapisane w zgodnym formacie.', en: '“{name}” was converted to a compatible format automatically.', de: '„{name}“ wurde automatisch in ein kompatibles Format umgewandelt.' },

  // Blocking errors: the reel cannot be created (shown after state_failed).
  fail_no_media: { pl: 'Żadnego z wybranych materiałów nie da się użyć. Dodaj zdjęcia (JPG, PNG) lub filmy (MP4) i spróbuj ponownie.', en: 'None of the chosen materials can be used. Add photos (JPG, PNG) or videos (MP4) and try again.', de: 'Keines der gewählten Materialien kann verwendet werden. Füge Fotos (JPG, PNG) oder Videos (MP4) hinzu und versuche es erneut.' },
  fail_render: { pl: 'Program do tworzenia filmów zatrzymał się mimo ponownej próby. Spróbuj ponownie – jeśli problem wróci, napisz „spróbuj z mniejszą liczbą zdjęć”.', en: 'The video engine stopped even after a second attempt. Please try again – if it happens again, say “try with fewer photos”.', de: 'Die Video-Engine ist auch beim zweiten Versuch stehen geblieben. Versuche es erneut – falls es wieder passiert, sage „versuche es mit weniger Fotos“.' },
  fail_output: { pl: 'Gotowy plik filmu jest niekompletny lub uszkodzony. Spróbuj ponownie.', en: 'The finished video file is incomplete or damaged. Please try again.', de: 'Die fertige Videodatei ist unvollständig oder beschädigt. Bitte versuche es erneut.' },
  fail_quality: { pl: 'Film nie przeszedł kontroli jakości. Spróbuj ponownie.', en: 'The video did not pass the quality check. Please try again.', de: 'Das Video hat die Qualitätsprüfung nicht bestanden. Bitte versuche es erneut.' },
  fail_interrupted: { pl: 'Tworzenie zostało przerwane, bo Claude zostało zamknięte lub uruchomione ponownie. Spróbuj ponownie.', en: 'Creating was interrupted because Claude was closed or restarted. Please try again.', de: 'Die Erstellung wurde unterbrochen, weil Claude geschlossen oder neu gestartet wurde. Bitte versuche es erneut.' },
  fail_plan: { pl: 'Nie udało się ułożyć scen z tych materiałów. Spróbuj z innymi zdjęciami lub filmami.', en: 'The scenes could not be arranged from these materials. Try other photos or videos.', de: 'Aus diesen Materialien ließen sich keine Szenen erstellen. Versuche es mit anderen Fotos oder Videos.' },

  // Files that add_media skips (the others are still used).
  import_unsupported: { pl: 'Pominięto plik „{name}” – ten format nie jest obsługiwany.', en: '“{name}” was skipped – this format is not supported.', de: '„{name}“ wurde ausgelassen – dieses Format wird nicht unterstützt.' },
  import_unreadable: { pl: 'Pominięto plik „{name}” – nie da się go odczytać.', en: '“{name}” was skipped – it cannot be read.', de: '„{name}“ wurde ausgelassen – die Datei kann nicht gelesen werden.' },
  import_empty: { pl: 'Pominięto plik „{name}” – plik jest pusty.', en: '“{name}” was skipped – the file is empty.', de: '„{name}“ wurde ausgelassen – die Datei ist leer.' },
  import_missing: { pl: 'Pominięto plik „{name}” – nie ma go już na dysku.', en: '“{name}” was skipped – it is no longer on the disk.', de: '„{name}“ wurde ausgelassen – die Datei ist nicht mehr vorhanden.' },
  import_too_large: { pl: 'Pominięto plik „{name}” – jest za duży.', en: '“{name}” was skipped – it is too large.', de: '„{name}“ wurde ausgelassen – die Datei ist zu groß.' },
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
