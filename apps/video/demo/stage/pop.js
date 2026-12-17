// Pop-outs on the iPhone (owner, 2026-12-17: "add some pop to the phone animations", after a
// reference where the app's cards lift off the screen): a part of the screen lifts toward the
// camera as its own slab, still showing the live recording, with a soft shadow on the screen
// under it and the rest of the screen dimmed a little; then it settles back into the glass.
//
// A shot's `pop` lists the parts: { rect: [u0, v0, u1, v1] (fractions of the screen from its
// top left), at (seconds into the shot), hold (seconds lifted), lift (mm), scale, r (corner,
// mm) }. Several parts with a little stagger lift as layers.
import * as THREE from "three";
import { PHONE, roundedPlane } from "./phone.js";

const MAX = 4;
const IN = 0.55;
const OUT = 0.45;
const Z = PHONE.d / 2;

/** Ease out with a little overshoot, so a part springs up rather than slides. */
const back = (x) => {
  const s = 1.35;
  const y = x - 1;
  return 1 + (s + 1) * y ** 3 + s * y ** 2;
};
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** How lifted a part is at shot time `local`: 0 flat, 1 up (overshooting a little on the way). */
export function popLevel(p, local, dur) {
  const at = p.at ?? 0.3;
  const end = Math.min(at + IN + (p.hold ?? 1.4), dur - OUT - 0.05);
  if (local < at || local > end + OUT) return 0;
  if (local < at + IN) return back(clamp((local - at) / IN));
  if (local <= end) return 1;
  return 1 - ease(clamp((local - end) / OUT));
}

function softShadow() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.filter = "blur(22px)";
  g.fillStyle = "rgba(10,24,40,1)";
  g.beginPath();
  g.roundRect(48, 48, 160, 160, 26);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makePops(phone, texture, screen) {
  const shadowTex = softShadow();
  // The screen marks the stencil, so a shadow never spills past the glass onto the studio.
  const glass = phone.getObjectByName("screen");
  Object.assign(glass.material, {
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.AlwaysStencilFunc,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  const onScreen = {
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.EqualStencilFunc,
    stencilZPass: THREE.KeepStencilOp,
  };
  // The rest of the screen, dimmed a little while a part is up.
  const scrim = new THREE.Mesh(
    roundedPlane(screen.w, screen.h, PHONE.corner - PHONE.bezel - 0.2, 48),
    new THREE.MeshBasicMaterial({
      color: "#0a1828",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  scrim.position.z = Z + 0.07;
  scrim.renderOrder = 2;
  phone.add(scrim);

  const slots = Array.from({ length: MAX }, () => {
    const group = new THREE.Group();
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        ...onScreen,
      }),
    );
    shadow.position.z = Z + 0.09;
    shadow.renderOrder = 3;
    phone.add(shadow);
    const card = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    // Its edge: a thin pale slab behind the face, so the part reads as a card from an angle.
    const edge = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: "#c3ccd6", roughness: 0.55, metalness: 0 }),
    );
    group.add(edge, card);
    group.visible = false;
    phone.add(group);
    return { group, card, edge, shadow, key: "" };
  });

  function shape(slot, p) {
    const [u0, v0, u1, v1] = p.rect;
    const r = p.r ?? 2.4;
    const key = `${p.rect.join(",")}:${r}`;
    if (slot.key === key) return;
    slot.key = key;
    const w = (u1 - u0) * screen.w;
    const h = (v1 - v0) * screen.h;
    const face = roundedPlane(w, h, Math.min(r, w / 2, h / 2), 16);
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), 1 - v1 + uv.getY(i) * (v1 - v0));
    uv.needsUpdate = true;
    slot.card.geometry.dispose();
    slot.card.geometry = face;
    const slab = roundedPlane(w, h, Math.min(r, w / 2, h / 2), 16);
    slot.edge.geometry.dispose();
    slot.edge.geometry = slab;
    slot.edge.position.z = -0.6;
    slot.w = w;
    slot.h = h;
    slot.cx = ((u0 + u1) / 2 - 0.5) * screen.w;
    slot.cy = (0.5 - (v0 + v1) / 2) * screen.h;
  }

  /**
   * Sets the parts for shot time `local` and returns how far up the highest one is (0–1), so
   * the phone can lean into it.
   */
  function update(list = [], local = 0, dur = 1) {
    let top = 0;
    slots.forEach((slot, i) => {
      const p = list[i];
      const k = p ? popLevel(p, local, dur) : 0;
      if (!p || k <= 0.001) {
        slot.group.visible = false;
        slot.shadow.material.opacity = 0;
        return;
      }
      shape(slot, p);
      top = Math.max(top, Math.min(1, k));
      const lift = (p.lift ?? 10) * k;
      const scale = 1 + ((p.scale ?? 1.04) - 1) * k;
      slot.group.visible = true;
      slot.group.position.set(slot.cx, slot.cy, Z + 0.3 + lift);
      slot.group.scale.setScalar(scale);
      // The shadow spreads and drifts down as the part rises (the key light is above).
      // (The drawn rectangle fills 160 of the texture's 256 pixels; the rest is its blur.)
      const spread = 1.6 * (1 + lift * 0.012);
      slot.shadow.scale.set(slot.w * spread, slot.h * spread + lift * 0.6, 1);
      slot.shadow.position.set(slot.cx + lift * 0.1, slot.cy - lift * 0.35, Z + 0.09);
      slot.shadow.material.opacity = 0.3 * Math.min(1, k);
    });
    scrim.material.opacity = 0.1 * top;
    return top;
  }

  return { update };
}
