// The player's scooter and its rider.
import * as THREE from 'three';
import { tint, merge, texture } from './city3d.js';
import { B, C, S, limb, wheel, hull } from './shapes.js';
import { reach } from './figure.js';

export const BLUE = '#1c3fae', LIME = '#d7f23a';
/** The rider's kit: one red for jacket, helmet, box and trim, a darker red for seams and shade, white for piping and lettering. */
export const RED = '#d3202c', DEEP = '#8f121d', PIPE = '#f6f1ea', SHINE = '#dfe4e6', JEANS = '#2c3a57', DARK = '#1d1e23';

export function makeScooter() {
  const root = new THREE.Group(), roll = new THREE.Group(), lean = new THREE.Group(), front = new THREE.Group(), man = new THREE.Group(); root.rotation.order = 'YXZ'; root.add(roll); roll.add(lean); man.position.set(0, .9, .12); lean.add(man);
  // roll tips the whole machine; lean is the body riding on its springs; man is the rider on the seat
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .08 }), cloth = new THREE.MeshLambertMaterial({ vertexColors: true });
  const add = (g, m, to = lean) => { const q = new THREE.Mesh(g, m); q.castShadow = true; q.receiveShadow = true; to.add(q); return q; };
  // forward is -z
  add(merge([
    hull([[.86, .5], [.9, .72], [.5, .84], [-.05, .8], [-.1, .4], [.25, .33], [.7, .36]], .4, '#e9edf5', .07),
    hull([[-.1, .3], [-.1, .36], [-.52, .36], [-.52, .3]], .42, '#2a2d35', .02),
    hull([[.62, .86], [.55, .95], [-.08, .92], [-.06, .82]], .34, '#25262b', .05),
    B(.13, .1, .05, 0, .66, .93, '#e02828'), B(.09, .06, .05, -.14, .64, .92, '#ff9f1c'), B(.09, .06, .05, .14, .64, .92, '#ff9f1c'),
    B(.24, .15, .02, 0, .47, .93, '#f8f8f0'), B(.1, .1, .5, .22, .34, .62, '#8b9098'),
    hull([[-.5, .33], [-.62, .36], [-.86, 1.02], [-.78, 1.06], [-.56, .62]], .44, '#e9edf5', .04),
  ]), paint);
  front.position.set(0, 0, -.78); lean.add(front);
  add(merge([limb([0, .32, -.06], [0, 1.06, .04], .035, '#9aa0a8'), hull([[-.34, .5], [-.1, .6], [.16, .5], [.12, .42], [-.28, .42]], .2, '#e9edf5', .03), hull([[-.12, .98], [-.06, 1.16], [.14, 1.1], [.12, .96]], .3, RED, .04), limb([-.36, 1.12, .12], [.36, 1.12, .12], .022, '#22242a'), S(.08, 0, 1.06, -.11, '#fffbe0'), limb([-.3, 1.12, .1], [-.36, 1.34, .04], .01, '#22242a'), limb([.3, 1.12, .1], [.36, 1.34, .04], .01, '#22242a'), S(.06, -.36, 1.38, .04, '#22242a'), S(.06, .36, 1.38, .04, '#22242a')]), paint, front);
  const wf = add(wheel(.27, .11), paint, front); wf.position.set(0, .27, -.06);
  const wb = add(wheel(.27, .12), paint); wb.position.set(0, .27, .62);
  // the rider: hips on the seat, a trunk that can twist round, and arms and legs with real joints
  const joint = (to, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g; }, V = (x, y, z) => new THREE.Vector3(x, y, z), trunk = joint(man, 0, .08, .04); trunk.rotation.order = 'YXZ';
  add(merge([limb([0, 0, 0], [0, .42, -.12], .175, RED), limb([-.13, .44, -.12], [.13, .44, -.12], .1, RED), limb([0, .0, 0], [0, .035, -.01], .183, DARK), limb([0, .235, -.067], [0, .262, -.075], .181, SHINE), limb([0, .272, -.078], [0, .284, -.081], .18, PIPE), limb([0, .49, -.135], [0, .535, -.145], .082, DEEP), limb([0, .5, -.14], [0, .62, -.16], .058, '#8a5a3c'), B(.012, .36, .012, 0, .24, -.258, PIPE, .28)]), cloth, trunk); add(merge([limb([-.09, .07, .03], [.09, .07, .03], .125, JEANS)]), cloth, man);
  { const back = texture(256, 256, x => { x.fillStyle = RED; x.fillRect(0, 0, 256, 256); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 76px "Anek"'; x.fillText('फटाफट', 128, 112, 230); x.font = '650 30px "Anek"'; x.fillText('DELIVERY', 128, 176, 200); }), p = new THREE.Mesh(new THREE.CylinderGeometry(.187, .187, .17, 12, 1, true, -.72, 1.44), new THREE.MeshLambertMaterial({ map: back })); p.position.set(0, .365, -.104); p.rotation.x = -.278; p.receiveShadow = true; trunk.add(p); }
  const arms = [-1, 1].map(s => { const up = joint(trunk, s * .21, .44, -.12), low = joint(up, 0, -.37, 0); add(merge([limb([0, 0, 0], [0, -.37, 0], .062, RED), limb([0, -.17, 0], [0, -.2, 0], .0655, PIPE)]), cloth, up); add(merge([limb([0, 0, 0], [0, -.27, 0], .053, RED), limb([0, -.27, 0], [0, -.295, 0], .05, DEEP), limb([0, -.29, 0], [0, -.33, 0], .038, '#8a5a3c'), S(.052, 0, -.36, 0, DARK, 1.15)]), cloth, low); return { s, up, low, w: 0, at: V(0, 0, 0), t: V(0, 0, 0), grip: V(s * .32, 1.135, .125), pole: V(s * .7, -.75, .2), high: V(s * .75, .5, -.1) }; });
  const legs = [-1, 1].map(s => { const up = joint(man, s * .13, .06, -.02), low = joint(up, 0, -.463, 0), foot = joint(low, 0, -.48, 0); add(limb([0, 0, 0], [0, -.463, 0], .085, JEANS, 8, .072), cloth, up); add(limb([0, 0, 0], [0, -.46, 0], .066, JEANS, 8, .055), cloth, low); add(B(.11, .09, .26, 0, -.03, -.06, '#f1f1ec'), cloth, foot); return { s, up, low, foot, t: V(0, 0, 0), pole: V(s * .25, .35, -1) }; });
  const head = add(merge([S(.165, 0, 0, 0, RED, 1.05), tint(new THREE.SphereGeometry(.168, 16, 8, Math.PI * 1.15, Math.PI * .7, 1.1, .75).rotateY(0), '#15171d'), B(.045, .03, .3, 0, .165, 0, PIPE), limb([-.12, -.1, .03], [-.07, -.17, -.06], .012, DARK), limb([.12, -.1, .03], [.07, -.17, -.06], .012, DARK)]), paint, trunk); head.position.set(0, .75, -.18); head.rotation.order = 'YXZ';
  const stop = new THREE.Mesh(new THREE.BoxGeometry(.15, .1, .03), new THREE.MeshBasicMaterial({ color: '#5a0f0a', toneMapped: false })); stop.position.set(0, .66, .965); lean.add(stop); const hot = new THREE.Color('#ff2a18'), cool = new THREE.Color('#5a0f0a');
  // the delivery box: the face the player looks at all day
  const logo = texture(512, 420, (x, w, h) => { x.fillStyle = RED; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.roundRect(28, 28, w - 56, h - 56, 34); x.stroke(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 142px "Anek"'; x.fillText('फटाफट', w / 2, 170, 420); x.font = '700 62px "Anek"'; x.fillStyle = '#fff'; x.fillText('PHATAPHAT', w / 2, 278, 390); x.fillStyle = 'rgba(255,255,255,.85)'; x.font = '600 32px "Anek"'; x.fillText('हॉर्न नको, भूक आहे', w / 2, 350, 390); });
  const box = new THREE.Group(); box.position.set(0, 0, .58); lean.add(box); // hollow, lined with foil, with a lid that hinges at the back
  add(merge([[-.295, 0, .03, .56], [.295, 0, .03, .56], [0, -.265, .56, .03], [0, .265, .56, .03]].flatMap(([x, z, w, d]) => [B(w, .5, d, x, 1.17, z, RED), B(w === .03 ? .006 : .55, .49, d === .03 ? .006 : .53, x * .938, 1.172, z * .93, '#c3c8cd')]).concat(B(.58, .06, .54, 0, .95, 0, '#aab0b6'), B(.5, .05, .5, 0, .9, 0, '#1c1d22'), B(.66, .045, .02, 0, .965, .284, SHINE), ...[-.16, .16].flatMap(z => [-1, 1].map(s => B(.012, .56, .045, s * .318, 1.165, z, DARK))), ...[-.16, .16].map(z => B(.64, .02, .05, 0, .885, z, DARK)))), cloth, box);
  const face = new THREE.MeshStandardMaterial({ map: logo, roughness: .8 }); for (const [x, z, ry, w] of [[.312, 0, Math.PI / 2, .56], [-.312, 0, -Math.PI / 2, .56], [0, .282, 0, .62]]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, .5), face); f.position.set(x, 1.17, z); f.rotation.y = ry; f.receiveShadow = true; box.add(f); }
  const lid = joint(box, 0, 1.42, .28); add(merge([B(.64, .035, .58, 0, .018, -.28, DEEP), B(.655, .012, .595, 0, .002, -.28, PIPE), B(.56, .02, .5, 0, -.008, -.28, '#b7bdc2'), B(.1, .012, .05, 0, .02, -.575, '#1c1d22')]), cloth, lid);
  // bought parts, one visible piece each
  const extra = {
    engine: add(merge([limb([.25, .36, .3], [.27, .5, 1.05], .055, '#c9ced6'), limb([.27, .5, 1.05], [.27, .51, 1.12], .06, '#c98a3a')]), paint),
    tyres: add(merge([[-.84], [.62]].flatMap(([z]) => [tint(new THREE.TorusGeometry(.17, .022, 8, 24).rotateY(Math.PI / 2).translate(.075, .27, z), RED), tint(new THREE.TorusGeometry(.17, .022, 8, 24).rotateY(Math.PI / 2).translate(-.075, .27, z), RED)])), paint),
box: add(merge([.42, .74].flatMap(z => [B(.02, .52, .05, -.32, 1.17, z, '#ff9d2e'), B(.02, .52, .05, .32, 1.17, z, '#ff9d2e'), B(.66, .02, .05, 0, .915, z, '#ff9d2e')]).concat(B(.05, .52, .02, -.3, 1.17, .872, '#ff9d2e'), B(.05, .52, .02, .3, 1.17, .872, '#ff9d2e'))), cloth),
    lamp: add(merge([S(.07, -.2, .96, -.14, '#fffbe0'), S(.07, .2, .96, -.14, '#fffbe0')]), paint, front),
  };
  const base = new THREE.Color('#e9edf5'), parts = [lean, front, man, trunk].flatMap(g => g.children.filter(m => m.material === paint)).map(m => { const c = m.geometry.attributes.color, at = []; for (let i = 0; i < c.count; i++) if (Math.abs(c.getX(i) - base.r) + Math.abs(c.getY(i) - base.g) + Math.abs(c.getZ(i) - base.b) < .004) at.push(i); return [c, at]; });
  const inv = new THREE.Matrix4(), foot = new THREE.Quaternion(), spot = V(0, 0, 0); let bob = 0, slouch = 0, down = 1;
  const body = { twist: 0, dip: 0, look: 0, hands: { [-1]: arms[0], 1: arms[1] } };
  return { root, lean, front, box, lid, body, dress(levels, hex) { for (const k in extra) extra[k].visible = levels[k] > 0; const p = new THREE.Color(hex); for (const [c, at] of parts) { for (const i of at) c.setXYZ(i, p.r, p.g, p.b); c.needsUpdate = true; } },
    /** pose comes from the physics: ground pitch, spring travel, lean angle. */
    update(dt, v, steer, pose, braking) {
      wf.rotation.x -= v * dt / .27; wb.rotation.x -= v * dt / .27; root.rotation.x = pose.pitch; roll.rotation.z = -pose.lean; lean.position.y = pose.heave; lean.rotation.x = pose.dive; wf.position.y = .27 - pose.heave - pose.dive * .84; wb.position.y = .27 - pose.heave + pose.dive * .62;
      front.rotation.y = -steer * .42 / (1 + v * .14); bob += (pose.heave - bob) * Math.min(1, dt * 9); slouch += (braking * -.13 + Math.min(.1, v * .007) - slouch) * Math.min(1, dt * 5);
      man.position.y = .9 + (bob - pose.heave) * .55; man.rotation.set(-slouch - pose.dive * .7, 0, pose.lean * .16); trunk.rotation.set(-body.dip, -body.twist, 0); head.rotation.set(slouch * .8 + pose.dive * .8 + body.dip * .5, -steer * .32 - body.look, pose.lean * .55); down += ((Math.abs(v) < .7 ? 1 : 0) - down) * Math.min(1, dt * 6); stop.material.color.copy(braking > .2 ? hot : cool);
    },
    /** Hands to the grips, or wherever a handover needs them; feet to the board, and one on the ground when standing still. */
    limbs() {
      root.updateWorldMatrix(true, true); inv.copy(trunk.matrixWorld).invert(); for (const a of arms) { a.t.copy(a.grip).applyMatrix4(front.matrixWorld); if (a.w > 0) a.t.lerp(a.at, a.w); reach(a.up, a.low, a.t.applyMatrix4(inv), .37, .36, spot.copy(a.pole).lerp(a.high, a.w)); }
      for (const l of legs) { l.t.set(l.s * .14, .46, -.32); if (l.s < 0) { l.t.lerp(spot.set(-.44, .13 - lean.position.y, -.03), down); l.t.y += Math.sin(down * Math.PI) * .06; } l.t.sub(man.position); reach(l.up, l.low, l.t, .463, .48, l.pole); l.foot.quaternion.copy(foot.copy(l.up.quaternion).multiply(l.low.quaternion).invert()); }
    } };
}
