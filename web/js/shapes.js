// Small building blocks for vehicles, people and street furniture. Every part carries its own colour, so one material draws them all.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, merge } from './city3d.js';
export const B = (w, h, d, x, y, z, c, rx = 0) => tint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c);
export const C = (r1, r2, h, x, y, z, c, seg = 12) => tint(new THREE.CylinderGeometry(r1, r2, h, seg).translate(x, y, z), c);
export const S = (r, x, y, z, c, sy = 1, seg = 14) => tint(new THREE.SphereGeometry(r, seg, Math.ceil(seg * .7)).scale(1, sy, 1).translate(x, y, z), c);
export const limb = (a, b, r, c, seg = 8, r2 = r) => { const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), g = r2 === r ? new THREE.CapsuleGeometry(r, D.length(), 3, seg) : new THREE.CylinderGeometry(r2, r, D.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().normalize())); g.translate(...A.addScaledVector(D, .5).toArray()); return tint(g, c); };
/** Copies of one model in different paint: only its pure white parts take the colour, so tyres, skin and glass keep theirs. */
export const paintable = o => { const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...o }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `vColor = vec4(1.);
#ifdef USE_COLOR
  vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  vColor.rgb *= mix(vec3(1.), instanceColor.rgb, step(.985, min(color.r, min(color.g, color.b))));
  if (color.r > .98 && color.b > .98 && color.g < .02) vColor.rgb = mix(vec3(.42), instanceColor.brg, .6); // the rider's shirt never quite matches the bike
#endif`); }; return m; };
export const wheel = (r, w, c = '#1b1b1e', hub = '#b9bdc4') => merge([tint(new THREE.TorusGeometry(r - w / 2, w / 2, 8, 20).rotateY(Math.PI / 2), c), tint(new THREE.CylinderGeometry(r * .5, r * .5, w * .8, 12).rotateZ(Math.PI / 2), hub)]);
/** A side profile (z, y) with rounded edges, widthwise along x. */
export function hull(points, width, color, bevel = .05, tight = false) { const s = new THREE.Shape(); points.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, bevelOffset: tight ? -bevel * .9 : 0 }); g.translate(0, 0, -(width - bevel * 2) / 2).rotateY(-Math.PI / 2); return tint(toCreasedNormals(g, .95), color); }
