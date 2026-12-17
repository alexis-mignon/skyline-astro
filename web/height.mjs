export function eyeHeight(floor,spacing,eye){
  if(!Number.isInteger(floor)||floor<0||!(spacing>0)||!(eye>=0))return NaN
  return floor*spacing+eye
}
