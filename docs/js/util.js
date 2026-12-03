export const fmt = d3.format(',');
export const fmtM = (v) =>
  v >= 1e6 ? `${d3.format('.1f')(v / 1e6)}M` : v >= 1e3 ? `${d3.format('.0f')(v / 1e3)}K` : `${v}`;
export const pct = d3.format('.0%');
export const usd = d3.format('$,.0f');

const tip = d3.select('#tooltip');
export function showTip(event, html) {
  tip.html(html).attr('hidden', null);
  const node = tip.node();
  const pad = 14;
  let x, y;
  if (event.clientX !== undefined && event.clientX !== 0) {
    x = event.clientX + pad;
    y = event.clientY + pad;
  } else {
    // keyboard focus: anchor to the element
    const r = event.target.getBoundingClientRect();
    x = r.right + pad;
    y = r.top;
  }
  const w = node.offsetWidth, h = node.offsetHeight;
  if (x + w > window.innerWidth - 8) x = window.innerWidth - w - 8;
  if (y + h > window.innerHeight - 8) y = window.innerHeight - h - 8;
  tip.style('left', `${x}px`).style('top', `${y}px`);
}
export function hideTip() {
  tip.attr('hidden', true);
}

// Make an SVG mark keyboard-accessible: focusable, Enter/Space = click, tooltip on focus.
export function accessible(sel, labelFn, tipFn, onActivate) {
  sel
    .attr('tabindex', 0)
    .attr('role', 'button')
    .attr('aria-label', labelFn)
    .on('click', (event, d) => onActivate(d))
    .on('keydown', (event, d) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onActivate(d);
      }
    })
    .on('mousemove focus', (event, d) => showTip(event, tipFn(d)))
    .on('mouseleave blur', hideTip);
  return sel;
}
