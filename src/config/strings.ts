/**
 * Every word the player reads, in one place, so the game can speak more than English.
 *
 * `sheng` is a first draft of a Sheng/Swahili voice for the UI. It is switchable in
 * Settings, and anything missing falls back to English.
 *
 * TODO(sheng): this draft needs a pass by someone who actually speaks Sheng day to day.
 * Sheng moves fast and varies by estate; corrections are very welcome.
 */

const en = {
  tagline: 'Free-roam Nairobi. No download.',
  play: 'Free Roam',
  playHint: 'Walk or drive the CBD',
  resume: 'Resume',
  backToMenu: 'Main menu',
  paused: 'Paused',
  settings: 'Settings',
  teleport: 'Teleport',
  teleportTitle: 'Where to?',
  comingSoon: 'Coming soon',
  battleRoyale: 'Battle Royale',
  battleRoyaleHint: 'Last one standing on campus',
  cityTour: 'CBD landmark tour',
  cityTourEyebrow: 'OPTIONAL ACTIVITY',
  cityTourDescription: 'Explore three real CBD landmarks in order.',
  cityTourNext: 'Next stop',
  cityTourFinding: 'Finding your next stop…',
  cityTourWithin: 'Arrival radius',
  cityTourStart: 'Start tour',
  cityTourEnd: 'End tour',
  cityTourComplete: 'CBD Landmark Tour complete! A new tour stamp is saved.',
  cityTourReached: 'Stop reached',
  cityTourSaved: 'Completed tours saved on this device',
  resumeTour: 'Resume landmark tour',
  tourContinueAt: 'Continue at',
  tourStamps: 'landmark tour stamps',
  multiplayer: 'Multiplayer',
  multiplayerHint: 'Roam with friends',
  welcome: 'Welcome to Nairobi',
  arrived: 'Arrived:',
  zoneEdge: 'Edge of the map. More of Nairobi is on the way.',
  qualityLowered: 'Graphics lowered to keep things smooth. Press O to change.',
  clickToPlay: 'Click to play',
  tapToPlay: 'Tap to play',
  speed: 'km/h',
  altitude: 'm above sea level',
  quality: 'Graphics',
  haze: 'Air',
  language: 'Language',
  sensitivity: 'Look sensitivity',
  invertY: 'Invert look up/down',
  showHints: 'Show controls',
  hazeClear: 'Clear',
  hazeHazy: 'Hazy',
  hazeDusty: 'Dusty',
  weather: 'Weather',
  volume: 'Volume',
  mute: 'Mute',
  unmute: 'Unmute',
  soundOff: 'Sound off',
  weatherSeason: 'Follow the season',
  weatherLongRains: 'Long rains',
  weatherShortRains: 'Short rains',
  weatherOff: 'Dry',
  qualityAuto: 'Auto',
  qualityHigh: 'High',
  qualityMedium: 'Medium',
  qualityLow: 'Low',
  cameraThird: 'Third person',
  cameraFirst: 'First person',
  loadFailed: 'The map did not load',
  retry: 'Try again',
  jump: 'Jump',
  sprint: 'Run',
  crouch: 'Duck',
  car: 'Car',
  boda: 'Boda boda',
  superbike: 'Superbike',
  matatu: 'Matatu',
  nganya: 'Nganya',
  drive: 'Drive',
  steer: 'Steer',
  ride: 'Ride',
  kiccLift: 'KICC lift',
  liftFloors: 'PgUp / PgDn pick the floor',
  liftStreet: 'You are on the street floor',
  liftRoof: 'You are on the roof deck',
  getOut: 'Get out',
  getOff: 'Get off',
  handbrake: 'Brake',
  tooFastToExit: 'Slow down to get out.',
  noRoomToExit: 'No room to get out here. Move the vehicle a little.',
  moveStick: 'Stick',
  controls: 'Controls',
  gear: 'Gear',
  revs: 'Engine revs',
  drivingHelpTouch: 'Stick to drive and steer · Brake for the handbrake',
  // ---- Nairobi fares: the optional job, and the wallet it fills
  fares: 'Nairobi fares',
  faresEyebrow: 'OPTIONAL JOB',
  faresHint: 'Roll into a glowing green ring and the fare is yours.',
  faresStart: 'Start fares',
  faresStop: 'Stop fares',
  faresOn: 'Fares on',
  faresOff: 'Fares off',
  faresPickup: 'Pick up at',
  faresDrop: 'Take them to',
  faresAboard: 'Fare aboard',
  faresRing: 'Find a green ring',
  faresPaid: 'Fare paid',
  faresEarned: 'earned on this device',
  faresStopped: 'Fares off. The rings stay on the map.',
  wallet: 'Wallet',
  coins: 'coins',
  // ---- a destination of your own, clicked onto the map
  gpsPin: 'Dropped pin',
  gpsSet: 'Pin set',
  gpsClear: 'Clear pin',
  gpsHint: 'Click anywhere on the map to drop a pin. The route shows here and on the radar.',
  gpsTo: 'GPS to',
  gpsOffMap: 'That is outside the mapped CBD. Try again closer in.',
  gpsLost: 'No mapped street reaches that pin yet.',
}

export type StringKey = keyof typeof en

/** Every word the game can say, for anything that has to check what the UI promises. */
export const STRING_KEYS = Object.keys(en) as StringKey[]

const sheng: Partial<Record<StringKey, string>> = {
  tagline: 'Zurura Kanairo. Bila download.',
  play: 'Twende!',
  playHint: 'Zurura tao kwa mguu ama na ndai',
  resume: 'Endelea',
  backToMenu: 'Rudi mwanzo',
  paused: 'Tulia kiasi',
  teleport: 'Ruka',
  teleportTitle: 'Unaenda wapi?',
  comingSoon: 'Inakam',
  multiplayerHint: 'Zurura na mabeshte',
  cityTour: 'Ziara ya landmarks tao',
  cityTourEyebrow: 'SHUGHULI YA HIARI',
  cityTourDescription: 'Tembelea landmarks tatu za CBD kwa mpangilio.',
  cityTourNext: 'Kituo kinachofuata',
  cityTourFinding: 'Tunatafuta kituo chako…',
  cityTourWithin: 'karibu',
  cityTourStart: 'Anza ziara',
  cityTourEnd: 'Maliza ziara',
  cityTourComplete: 'Ziara ya CBD imeisha! Stempu mpya imehifadhiwa.',
  cityTourReached: 'Umefika',
  cityTourSaved: 'Ziara zilizokamilika zimehifadhiwa kwenye kifaa hiki',
  resumeTour: 'Endelea na ziara ya CBD',
  tourContinueAt: 'Endelea kwenye',
  tourStamps: 'stempu za ziara',
  welcome: 'Karibu Kanairo',
  arrived: 'Umefika:',
  zoneEdge: 'Mwisho wa ramani. Kanairo zaidi inakam.',
  clickToPlay: 'Bonyeza uanze',
  tapToPlay: 'Gusa uanze',
  language: 'Lugha',
  jump: 'Ruka',
  sprint: 'Chomoka',
  crouch: 'Inama',
  car: 'Ndai',
  boda: 'Nduthi',
  superbike: 'Moto Kasi',
  matatu: 'Mat',
  nganya: 'Nganya',
  drive: 'Endesha',
  steer: 'Odia',
  ride: 'Panda',
  kiccLift: 'Lifti ya KICC',
  controls: 'Vidhibiti',
  gear: 'Gia',
  revs: 'RPM',
  liftFloors: 'PgUp / PgDn chagua floor',
  getOut: 'Shuka',
  getOff: 'Shuka',
  handbrake: 'Breki',
  tooFastToExit: 'Punguza speed kwanza ndio ushuke.',
  noRoomToExit: 'Hakuna nafasi ya kushuka hapa. Sogeza gari kiasi.',
  weather: 'Hali ya anga',
  volume: 'Sauti',
  mute: 'Nyamaza',
  unmute: 'Sikiliza',
  weatherSeason: 'Fuata msimu',
  weatherLongRains: 'Masika',
  weatherShortRains: 'Vuli',
  weatherOff: 'Kiangazi',
  // ---- Fares na shughuli za tao
  fares: 'Fares za Kanairo',
  faresEyebrow: 'SHUGHULI YA HIARI',
  faresHint: 'Ingia kwenye ringi ya kijani, fare ikuwe.',
  faresStart: 'Anza fares',
  faresStop: 'Simamisha fares',
  faresOn: 'Fares ziwash',
  faresOff: 'Fares zimezim',
  faresPickup: 'Chukua kwa',
  faresDrop: 'Mpeleke',
  faresAboard: 'Mteja yuko ndani',
  faresRing: 'Tafuta ringi ya kijani',
  faresPaid: 'Fare imelipwa',
  faresEarned: 'zimepatikana kwenye kifaa hiki',
  faresStopped: 'Fares zimezimwa. Ringi zitabaki kwenye ramani.',
  wallet: 'Pochi',
  coins: 'koins',
  // ---- Destination yako mwenyewe
  gpsPin: 'Pin uliyoweka',
  gpsSet: 'Pin iko ndani',
  gpsClear: 'Ondoa pin',
  gpsHint: 'Bonyeza ramani kupiga pin. Njia itatokea hapa na kwenye radar.',
  gpsTo: 'GPS kwenda',
  gpsOffMap: 'Nje ya ramani ya tao. Jaribu karibu zaidi.',
  gpsLost: 'Hakuna barabara iliyopangiwa inafika kwenye pin hii.',
}

export type Language = 'en' | 'sheng'

export const LANGUAGES: readonly { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'sheng', label: 'Sheng (draft)' },
]

const TABLES: Record<Language, Partial<Record<StringKey, string>>> = { en, sheng }

export function translate(language: Language, key: StringKey): string {
  return TABLES[language][key] ?? en[key]
}

/**
 * Shown one at a time on the loading screen. Keep them true and short.
 *
 * Both halves are written together, on purpose: a tip that only exists in English is a tip that
 * silently disappears for a player who picked Sheng, and the rotation would look like it was
 * stuttering. `strings.test.ts` counts the two halves and the keys each one names.
 */
export interface LoadingTip {
  en: string
  sheng: string
}

export const LOADING_TIPS: readonly LoadingTip[] = [
  {
    en: 'Nairobi comes from the Maasai "Enkare Nyrobi": the place of cool waters.',
    sheng: 'Nairobi imetoka kwa Maasai "Enkare Nyrobi": mahali pa maji baridi.',
  },
  {
    en: 'The CBD sits about 1,660 m above sea level. The altimeter in the HUD is real.',
    sheng: 'Tao liko takriban 1,660 m juu ya bahari. Alimeta kwenye HUD ni halisi.',
  },
  {
    en: 'A handful of superbikes wait at fuel stations across the CBD. The fastest thing in Nairobi has two wheels.',
    sheng:
      'Superbike chache zinasubiri fuel stops kote CBD. Kasi zaidi Kanairo ina magurudumu mawili.',
  },
  {
    en: 'KICC opened in 1973 and was for years the tallest building in the city.',
    sheng: 'KICC ilifunguliwa 1973 na kwa miaka ilikuwa jengo refu zaidi Kanairo.',
  },
  {
    en: 'Every street here comes from OpenStreetMap. Map a missing building and it shows up in the game.',
    sheng:
      'Kila barabara imetoka OpenStreetMap. Panga jengo lililokosekana, litatokea kwenye game.',
  },
  {
    en: 'Hold Shift to sprint. Press T to open the map and jump between landmarks.',
    sheng: 'Shikilia Shift ili kwenda mbio. Bonyeza T kufungua ramani na kuruka kwenye landmarks.',
  },
  {
    en: 'Talanta Sports City seats 60,000 and has no running track. Press Z at the east gate for the tour.',
    sheng:
      'Talanta Sports City ina viti 60,000 na hakuna track ya kukimbilia. Fungua Z ukishafika East Gate kwa tour.',
  },
  {
    en: 'October and November are jacaranda season. Look for the purple trees along the avenues.',
    sheng: 'Oktoba na Novemba ni msimu wa jacaranda. Tafuta miti ya zambarau kando ya avenues.',
  },
  {
    en: 'Press [ and ] to move the sun. Nairobi at dusk is worth a look.',
    sheng: 'Bonyeza [ na ] kusogeza jua. Kanairo saa ya dusk ni thamani ya kuangalia.',
  },
  {
    en: 'Press G near a Nganya to ride inside with its music on.',
    sheng: 'Bonyeza G karibu na nganya ili kupanda ndani na muziki waka.',
  },
  {
    en: "Walk to KICC's street entrance and press E for the lift to the roof deck.",
    sheng: 'Tembea hadi mlango wa KICC wa barabarani, bonyeza E kwa lifti ya kwenda juu.',
  },
  {
    en: 'Press V to cycle the engine note — the Subaru Boxer rumble is in there.',
    sheng: 'Bonyeza V kubadili sauti ya injini — Boxer ya Subaru iko ndani.',
  },
  {
    en: 'Roll into a glowing green ring at Kencom, KICC or the Railway Station and the fare is yours.',
    sheng: 'Ingia kwenye ringi ya kijani kwenye Kencom, KICC au Station na fare ikuwe yako.',
  },
  {
    en: 'Press T, then click anywhere on the map: that pin becomes your GPS destination.',
    sheng: 'Bonyeza T kufungua ramani, kisha gusa popote: pin hiyo inakuwa destination yako.',
  },
  {
    en: 'A boda is quicker through traffic but pays less per fare than an nganya.',
    sheng: 'Nduthi ni ya haraka kwenye foleni lakini malipo yake ni madogo kuliko nganya.',
  },
  {
    en: 'Press F next to any vehicle to get in, and again to get out — even a matatu.',
    sheng: 'Bonyeza F karibu na gari lolote kuingia, na tena kushuka — hata matatu.',
  },
]

/** The tip for a slot in the rotation. Missing translations fall back to English. */
export function loadingTip(language: Language, index: number): string {
  const tip = LOADING_TIPS[Math.abs(Math.trunc(index)) % LOADING_TIPS.length]
  return language === 'sheng' ? tip.sheng : tip.en
}
