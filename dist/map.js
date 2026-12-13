const navy = '#092749';
const series = (length, draw) => Array.from({ length }, (_, i) => draw(i)).join('');

// Offset neighboring contours together to form the two ridges around the piste.
function relief(forest) {
  const contours = series(45, i => {
    const y = 10 * i - 48;
    const a = Math.round(25 * Math.sin(i / 4.1)), b = Math.round(32 * Math.cos(i / 4.8));
    const line = `M-8 ${y + a} C42 ${y+a+16} 40 ${y+b+50} 92 ${y+b+38}
      S142 ${y-32} 190 ${y-25} S240 ${y-b+45} 288 ${y-b+25} S325 ${y-a-23} 368 ${y-a-12}`;
    return `<path d="${line}" stroke-width="${i % 5 ? .75 : 1.5}"/>`;
  });
  const groves = [[37,80], [317,153], [50,257], [326,295], [305,53], [44,175]];
  const trees = groves.slice(0, forest ? 6 : 3).map(([x,y], k) => series(forest ? 13 : 5, i => {
    const dx = Math.round(26 * Math.sin(i*2.4 + k)), dy = (i*17 + k*11) % 46 - 23;
    return `<path transform="translate(${x+dx} ${y+dy}) scale(${.7 + .13*(i%4)})" d="M0-8 3-2H2L5 3H1V5H-1V3H-5L-2-2H-3Z"/>`;
  })).join('');
  return `<rect width="360" height="340" fill="#e1f1f7"/>
    <g stroke="#b6d5e2" fill="none">${contours}</g>
    <g fill="#588d91" opacity=".69">${trees}</g>`;
}

export function trailMap(course, player = null) {
  const { start, end, length, gates, ramps, color } = course;
  const x = value => Math.round(180 + 1.55 * value);
  const y = s => Math.round(40 + 260 * s / length);
  const route = series(131, i => `${i ? 'L' : 'M'}${x(course.center(i * length / 130))} ${40+i*2}`);
  const label = (name, px, py) => `<text x="${px}" y="${py}" text-anchor="middle" fill="${navy}"
    font-family="Barlow, sans-serif" font-weight="800" font-size="16" stroke="#e1f1f7" stroke-width="5"
    paint-order="stroke">${name}</text>`;
  const from = x(course.center(0)), to = x(course.center(length));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 340" role="img"
    aria-label="${start} to ${end}" width="100%" height="100%">
    ${relief(course.forest)}
    <g stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="${route}" stroke="${navy}" stroke-opacity=".1" stroke-width="11" transform="translate(0 2)"/>
      <path d="${route}" stroke="white" stroke-width="10"/>
      <path d="${route}" stroke="${color}" stroke-width="4"/>
    </g>
    <g fill="white" stroke="${color}" stroke-width="2">
      ${gates.map(g => `<circle cx="${x(g.x)}" cy="${y(g.s)}" r="2.7"/>`).join('')}
    </g>
    ${ramps.map(r => `<path transform="translate(${x(r.x)} ${y(r.s)})" d="M-5 3 4-4V3Z" fill="${navy}" stroke="white" stroke-width="1.5"/>`).join('')}
    ${label(start, from, 21)}${label(end, to, 330)}
    <g fill="${navy}" stroke="white" stroke-width="2">
      <circle cx="${from}" cy="40" r="11"/><circle cx="${to}" cy="300" r="11"/>
    </g>
    <path transform="translate(${from} 40)" d="M-4-6V6M-4-5H5L2-2 5 1H-4" stroke="white" stroke-width="1.5" fill="white"/>
    <path transform="translate(${to-6} 294)" d="M0 0h4v4H0ZM8 0h4v4H8ZM4 4h4v4H4ZM0 8h4v4H0ZM8 8h4v4H8Z" fill="white"/>
    ${player ? `<g transform="translate(${x(player.x)} ${y(player.s)})" fill="${navy}">
      <circle r="16" opacity=".2"/><circle r="9" stroke="white" stroke-width="3"/>
      <path d="M-5-4 0-2 5-4 0 6Z" fill="white"/></g>` : ''}
  </svg>`;
}
