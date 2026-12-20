export interface City {
  name?: string
  x: number
  y: number
  /** décalage du libellé par rapport au point */
  dx?: number
  dy?: number
  anchor?: 'start' | 'end' | 'middle'
}

export const HERO_BADGES = [
  { icon: 'check', label: 'Contenu médical complet' },
  { icon: 'cap', label: 'Support pédagogique interactif' },
  { icon: 'users', label: 'Par des étudiants pour des étudiants' },
] as const

export const FEATURES = [
  {
    icon: 'users',
    title: 'Enseignants Experts',
    text: 'Apprenez auprès de résidents et majors passionnés qui apportent expertise clinique, rigueur et méthodes interactives pour réussir vos épreuves.',
    tone: 'navy',
  },
  {
    icon: 'headset',
    title: 'Tuteurs Quotidiens',
    text: 'Connectez-vous avec des tuteurs chaque jour via des séances en direct et des entraînements QCM pour rester régulier et confiant.',
    tone: 'blue',
  },
  {
    icon: 'award',
    title: 'Apprentissage Interactif',
    text: "Profitez de leçons interactives, d'arbres décisionnels et d'ateliers cliniques thématiques animés par des praticiens de terrain.",
    tone: 'yellow',
  },
] as const

export const CONTACT = {
  email: 'elitemed250@gmail.com',
  phone: '+213 560 79 40 77',
  address: 'Faculté de Médecine, Constantine, Algérie',
}

/** Coordonnées dans le repère du viewBox de AlgeriaMap (1280 × Figma). */
export const CITIES: City[] = [
  { name: 'Alger Center', x: 1112, y: 264, dx: -22, dy: -19, anchor: 'middle' },
  { name: 'Tizi Ouzou', x: 1156, y: 254, dx: 2, dy: -10, anchor: 'middle' },
  { name: 'Béjaïa', x: 1215, y: 252, dx: 14, dy: -9, anchor: 'start' },
  { name: 'Oran', x: 1040, y: 280, dx: -10, dy: -7, anchor: 'end' },
  { name: 'Blida', x: 1082, y: 268, dx: 36, dy: 7, anchor: 'start' },
  { name: 'Sétif', x: 1171, y: 264, dx: 2, dy: 11, anchor: 'middle' },
  { name: 'Constantine', x: 1197, y: 264, dx: 10, dy: 9, anchor: 'start' },
  { name: 'Eluila', x: 1135, y: 285, dx: 18, dy: -4, anchor: 'start' },
  { name: 'Batna', x: 1183, y: 289, dx: 8, dy: 2, anchor: 'start' },
  { name: 'Chlef', x: 1088, y: 284, dx: 4, dy: 13, anchor: 'middle' },
  { name: 'Tlemcen', x: 1025, y: 303, dx: -9, dy: 2, anchor: 'end' },
  { name: 'Sidi Bel Abbès', x: 1049, y: 296, dx: 16, dy: 12, anchor: 'start' },
  { name: 'Djelfa', x: 1127, y: 304, dx: 3, dy: 12, anchor: 'start' },
  { name: 'Tiaret', x: 1096, y: 315, dx: 5, dy: 11, anchor: 'start' },
  { name: 'Biskra', x: 1187, y: 328, dx: 8, dy: 12, anchor: 'start' },
  { name: 'Donge', x: 1056, y: 329, dx: 3, dy: 13, anchor: 'start' },
  { name: 'Masurla', x: 1003, y: 375, dx: 12, dy: 2, anchor: 'start' },
  { name: 'Belan', x: 1174, y: 361, dx: 2, dy: 12, anchor: 'start' },
  { name: 'Lilar', x: 892, y: 454, dx: 10, dy: 2, anchor: 'start' },
  { name: 'Adrar', x: 970, y: 495, dx: 10, dy: 2, anchor: 'start' },
  { name: 'Tamanrasset', x: 1166, y: 544, dx: 1, dy: 13, anchor: 'middle' },
  { x: 1117, y: 325 },
  { x: 1138, y: 353 },
  { x: 1057, y: 460 },
  { x: 1066, y: 478 },
  { x: 1049, y: 281 },
  { x: 1134, y: 257 },
]
