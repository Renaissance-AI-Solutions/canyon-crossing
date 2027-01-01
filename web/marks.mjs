const paths={
  book:'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
  podium:'M2 20h20V10h-6V4H8v9H2zm6 0V13m8-3v10',
  arc:'M2 18Q12-7 22 18m-5-1 5 1 1-5',
  again:'M4 11a8 8 0 1 1 2 6M4 5v6h6',
  play:'M6 3 21 12 6 21z',pause:'M5 4h5v16H5zM14 4h5v16h-5z',close:'M5 5l14 14M5 19 19 5',
  in:'M4 14v6h16v-6M12 4v12M7 9l5-5 5 5',out:'M4 14v6h16v-6M12 3v12M7 10l5 5 5-5',
  deck:'M2 16h20M4 16v5m16-5v5M3 16V7l6 9 6-9 6 9M3 7h18',
  braces:'M2 19h20L12 4zm5 0 5-7 5 7m-5-7V4',
  drive:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M9 12H3m12 0h6m-9-3V3m0 12v6',
  cells:'M13 2 5 14h6v8l8-12h-6z',wings:'M2 6h20l-5 4H3zm1 4 2 4h10l2-4M5 14l3 4h5l2-4',
  pads:'M5 3h14M12 3v3l-6 2 12 3-12 3 12 3-6 1v3m-7 0h14',
  brakes:'M7 4v16m-4-4V8m9 8 8-4-8-4zm9-12v16',
  fan:'M12 12C7 9 5 1 12 2s3 7 0 10c6-1 13 3 8 8-4 4-8-3-8-8-2 6-10 11-10 4s5-5 10-4'
};
export function icon(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
}
export function applyIcons(root=document){
  root.querySelectorAll('i[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});
}
// Small pictograms are computed from the same parts as the full vehicle.
export function thumbnail(d){
  const cabin='<path fill="#dce4e5" d="M55 20h8l3 8-4 3H50l-1-4h6z"/><path fill="#28343c" d="M59 22h6v4h-6z"/><path fill="currentColor" d="M48 26h7l5 6h14v6H44v-8z"/>';
  const wheels='<g fill="#15191b" stroke="#9ba9b0" stroke-width="1.5"><circle cx="46" cy="39" r="4"/><circle cx="75" cy="39" r="4"/></g>';
  const wing=d.wings?'<path fill="currentColor" d="M24 14 93 11 101 14 65 21 32 19z"/><path fill="#dfe9ee" d="m49 17 3 0 12 17h-3zm26 0-13 16h3l13-16zM25 20 9 12 13 30l14 2z"/>':'';
  const deck=d.deck?'<path fill="none" stroke="currentColor" stroke-width="2" d="M7 42h106v8H7z M8 50l9-8 9 8 9-8 9 8 9-8 9 8 9-8 9 8 9-8 9 8 9-8"/><path fill="currentColor" d="M26 38h60v4H26z"/>':'';
  const fan=d.pulses.length?'<g fill="currentColor"><path d="M32 28 31 22 9 23l6-4 38 1-7 4h-9l2 6zM69 27l9-7h36l-4 4H82l-4 6z"/><path fill="#d6e4e8" d="M16 27h20v5H16zm65-1h21v5H81z"/></g>':'';
  const launch=d.cells&&!d.wings?'<path fill="#b0bfc6" d="M17 38h36v6H17zm6-4 6-14 3 13 9-12-1 17z"/><path fill="currentColor" d="M6 37h36v6H6l6-3z"/>':'';
  return '<svg viewBox="0 0 120 56" class="mini" aria-hidden="true"><ellipse cx="60" cy="48" rx="42" ry="2.7" fill="#0a1014" opacity=".55"/>'+deck+'<g transform="translate(0 '+(d.deck?-2:1)+')">'+launch+wing+cabin+'<path fill="currentColor" d="M22 30h47l17 3 10 5H24z"/><path fill="#dce4e5" d="M40 32h22l8 2H40z"/>'+fan+(d.drive||d.brakes?wheels:'')+'</g></svg>';
}
