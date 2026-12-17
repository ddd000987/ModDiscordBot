const paths = {
  bot: 'M12 7V3H9 M6 7h12q3 0 3 3v7q0 3-3 3H6q-3 0-3-3v-7q0-3 3-3Z M8.5 12v3m7-3v3 M1 12v3m22-3v3',
  store: 'M3 10v10q0 1 1 1h16q1 0 1-1V10 M2 8l2-5h16l2 5a3.33 3.33 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.33 3.33 0 0 1 2 8Z M9 21v-6h6v6',
  plugins: 'M4 4h5a3 3 0 1 1 6 0h4v5a3 3 0 1 1 0 6v5h-5a3 3 0 1 0-6 0H4v-5a3 3 0 1 0 0-6Z',
  general: 'M4 6h6m4 0h6M4 12h11m4 0h1M4 18h1m4 0h11 M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M19 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  light: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  dark: 'M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
  system: 'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-4 0h8',
  key: 'M9 10a6 6 0 1 1 5 5l-2 2H9v3H6v2H2v-5Z M16 8h.1',
  show: 'M2 12Q12-3 22 12 12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18 M9 6q7-2 13 6l-3 4M5 8l-3 4q6 8 13 6',
  connect: 'M12 2v10 M6 5a9 9 0 1 0 12 0',
  invite: 'M15 20v-2q0-4-6-4t-6 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 11h6m-3-3v6',
  external: 'M7 17 19 5H8m11 0v11',
  refresh: 'M21 4v6h-6M3 20v-6h6 M21 10A9 9 0 0 0 4 8m-1 6a9 9 0 0 0 17 2',
  language: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2q-9 10 0 20 9-10 0-20',
  auto: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  logs: 'M4 6l6 6-6 6m9 0h7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
