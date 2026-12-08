const designIds = ['door','private','event','booked','door-sales','food','cocktail','horsebox'];
const paperSizes = ['A1','A2','A3','A4','A5','A6'];
const maxCopies = 99999;

function normaliseList(raw) {
  return Object.fromEntries(designIds.map(id => [id, Object.fromEntries(paperSizes.flatMap(size => {
    const value = raw?.[id]?.[size];
    return Number.isInteger(value) && value >= 1 && value <= maxCopies ? [[size, value]] : [];
  }))]));
}
function validEdit(edit) {
  if (!edit || !/^[a-f0-9-]{36}$/.test(edit.id) || !designIds.includes(edit.design) || !paperSizes.includes(edit.size)) return false;
  if (edit.kind === 'select' || edit.kind === 'remove') return true;
  if (edit.kind === 'step') return edit.value === 1 || edit.value === -1;
  return edit.kind === 'set' && Number.isInteger(edit.value) && edit.value >= 1 && edit.value <= maxCopies;
}
function applyEdit(list, edit) {
  const row = list[edit.design], size = edit.size, before = row[size];
  if (edit.kind === 'remove') delete row[size];
  else if (edit.kind === 'select') row[size] = before || 1;
  else if (before && edit.kind === 'step') row[size] = Math.max(1, Math.min(maxCopies, before + edit.value));
  else if (before && edit.kind === 'set') row[size] = edit.value;
}
export {normaliseList, validEdit, applyEdit};
