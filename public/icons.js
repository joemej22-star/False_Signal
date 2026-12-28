const drawings = {
  silenced_pistol: 'M2 7h13v5H7l-2 6H2l2-6H2zM15 8h7v3h-7M8 12v3h4v-3',
  tactical_knife: 'M3 21l6-6M5 13l6 6M7 14 17 4l5-2-2 6-10 9M12 12l6-6',
  c4_bomb: 'M5 7h14v14H5zM3 8v12M21 8v12M8 10h8v5H8zM8 18h1m3 0h1m3 0h.1M9 7Q7-1 13 3t3 4',
  jihad: 'M12 2l2 5 5-2-1 5 4 3-5 2 1 6-6-3-6 3 1-6-5-2 4-3-1-5 5 2zM12 9v4m0 2v.2',
  newton_launcher: 'M2 8h9v7H7l-2 5H2l2-5H2zM11 6v11m4-10q4 4 0 9m4-12q6 7 0 15',
  poltergeist: 'M4 21V10a8 8 0 1 1 16 0v11l-4-3-4 3-4-3zM9 10v2m6-2v2',
  teleporter: 'M3 7h14l-4-4m8 14H7l4 4M19 5l2 2-2 2M5 15l-2 2 2 2',
  disguiser: 'M2 9q10 3 20 0l-2 8-5 1-3-3-3 3-5-1zM6 12l3 1m6 0 3-1M5 6h14l-2-4-5 1-5-1z',
  radar: 'M22 12a10 10 0 1 1-10-10M18 12a6 6 0 1 1-6-6M12 12l8-9M4 5l2 2',
  sabotage: 'M14 4l-4 4-6-4 1 5 5 2 9 10 2-3-9-9 5-2 2-5zM8 15l-5 5',
  scanner: 'M4 2c0 9 16 11 16 20M20 2C20 11 4 13 4 22M5 5h14M8 9h8M8 15h8M5 19h14',
  golden_deagle: 'M2 6h20v6H9l-3 7H2l2-7H2zM11 12v3h4v-3M5 3v3m13-3v3m-7 3h6',
  defuser:
    'M8 13l11-10m-4 10L5 3M9 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m13 0a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  armor: 'M4 4l4-2 4 4 4-4 4 2-1 6 2 3-2 8H5l-2-8 2-3zM8 12h8M8 16h8',
  binoculars:
    'M10 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0m12 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 15 6 5h4v11m4 0V5h4l4 10M10 10h4',
  play: 'M6 3l15 9-15 9z',
  locker: 'M4 3h16v18H4zM12 3v18M7 7h2m6 0h2m-9 5v2m8-2v2',
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
  gear: 'M9 3l1-2h4l1 2 2 1 3-.2 2 3-1.5 2.5v4.5L22 16l-2 4-3-.3-2 1-1 2h-4l-1-2-2-1-3 .2-2-3 1.5-2.6V10L2 7.3l2-3.5 3 .2z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3zM17 9l5 6m-5 0 5-6',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a5 5 0 0 1 5-4h6a5 5 0 0 1 5 4v2',
  group:
    'M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M17 4q6 3 0 7m2 4q4 1 3 5',
  plus: 'M12 4v16M4 12h16',
  right: 'M9 5l7 7-7 7',
  join: 'M13 3h6q2 0 2 2v14q0 2-2 2h-6M2 12h13M9 6l6 6-6 6',
  dice: 'M6 2l15 4-4 15L2 17z M8.3 7h.4M15 9h.4m-8.8 5H7m6.3 2h.4M11 11.5h.4',
  pin: 'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close: 'M5 5l14 14M19 5 5 19',
  copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
  crown: 'M2 5l5 5 5-7 5 7 5-5-3 13H5zM6 21h12',
  bot: 'M4 7h16v13H4zM12 2v5M1 12v4m22-4v4M8 12v2m8-2v2M9 17h6',
  check: 'M4 13l5 5L20 6',
  wifi: 'M3 20h2v-4H3zM10 20h2v-9h-2zM17 20h2V4h-2z',
  cross: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  bag: 'M3 7h18l-1 14H4zM8 7a4 4 0 1 1 8 0',
  watch: 'M2 12q10-15 20 0Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
}
export const icon = (name, cls = '') =>
  '<svg class="' +
  cls +
  '" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="' +
  (name === 'play' ? 'currentColor' : 'none') +
  '" aria-hidden="true"><path d="' +
  drawings[name] +
  '"/></svg>'
