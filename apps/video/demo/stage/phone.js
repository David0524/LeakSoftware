// A modern iPhone built in Three.js for the demo film: a Deep Blue aluminum frame (close to the
// brand's navy), a black glass front with the Dynamic Island, the screen showing the app's real
// recording (a canvas texture), a clear cover glass that picks up the studio's reflections, the
// side buttons and the full-width camera plateau on the back. Units are millimeters; the phone
// stands on the origin facing +Z.
import * as THREE from "three";

export const PHONE = { w: 71.9, h: 150, d: 8.75, corner: 11.6, bezel: 1.55 };

function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** A flat rounded rectangle whose UVs run 0–1 across it (ShapeGeometry's run in shape units). */
export function roundedPlane(w, h, r, segments = 24) {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), segments);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  uv.needsUpdate = true;
  return g;
}

export function buildPhone(screenTexture) {
  const { w, h, d, corner, bezel } = PHONE;
  const phone = new THREE.Group();

  // The frame: extruded with a generous bevel, so its edge catches a highlight.
  const frameGeo = new THREE.ExtrudeGeometry(roundedRect(w - 2, h - 2, corner - 1), {
    depth: d - 2,
    bevelEnabled: true,
    bevelThickness: 1,
    bevelSize: 1,
    bevelSegments: 8,
    curveSegments: 48,
  });
  frameGeo.translate(0, 0, -(d - 2) / 2);
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#3d5a7c"),
    metalness: 0.95,
    roughness: 0.24,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
  });
  phone.add(new THREE.Mesh(frameGeo, frameMat));

  // The front: black glass edge to edge, then the screen, then the cover glass.
  const front = new THREE.Mesh(
    roundedPlane(w - 0.6, h - 0.6, corner - 0.3, 48),
    new THREE.MeshPhysicalMaterial({
      color: "#050608",
      roughness: 0.15,
      metalness: 0,
      clearcoat: 1,
    }),
  );
  front.position.z = d / 2 + 0.02;
  phone.add(front);

  const sw = w - bezel * 2 - 0.6;
  const sh = h - bezel * 2 - 0.6;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
  const screen = new THREE.Mesh(roundedPlane(sw, sh, corner - bezel - 0.2, 48), screenMat);
  screen.position.z = d / 2 + 0.05;
  screen.name = "screen";
  phone.add(screen);

  // The Dynamic Island.
  const island = new THREE.Mesh(
    roundedPlane(20.5, 6.1, 3.05, 16),
    new THREE.MeshPhysicalMaterial({ color: "#000000", roughness: 0.2, clearcoat: 1 }),
  );
  island.position.set(0, sh / 2 - 5.4, d / 2 + 0.08);
  phone.add(island);

  // The cover glass: nearly clear, reflects the studio a little.
  const glass = new THREE.Mesh(
    roundedPlane(w - 0.6, h - 0.6, corner - 0.3, 48),
    new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      metalness: 0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.07,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      depthWrite: false,
    }),
  );
  glass.position.z = d / 2 + 0.12;
  phone.add(glass);

  // Side buttons.
  const buttonMat = frameMat.clone();
  buttonMat.roughness = 0.28;
  const button = (len, y, side) => {
    const g = new THREE.CapsuleGeometry(0.9, len, 8, 16);
    const m = new THREE.Mesh(g, buttonMat);
    m.position.set(side * (w / 2 + 0.15), y, 0);
    m.scale.z = 1.8;
    phone.add(m);
  };
  button(4.5, h / 2 - 28, -1); // Action button
  button(10, h / 2 - 42, -1); // volume up
  button(10, h / 2 - 56, -1); // volume down
  button(17, h / 2 - 46, 1); // side button
  button(12, -h / 2 + 52, 1); // Camera Control

  // The back: matte glass in the frame's color, and the camera plateau with three lenses.
  const back = new THREE.Mesh(
    roundedPlane(w - 0.6, h - 0.6, corner - 0.3, 48),
    new THREE.MeshPhysicalMaterial({ color: "#33465f", metalness: 0.4, roughness: 0.55 }),
  );
  back.rotation.y = Math.PI;
  back.position.z = -d / 2 - 0.02;
  phone.add(back);
  const plateauGeo = new THREE.ExtrudeGeometry(roundedRect(w - 4, 34, 8), {
    depth: 1.6,
    bevelEnabled: true,
    bevelThickness: 0.6,
    bevelSize: 0.6,
    bevelSegments: 6,
    curveSegments: 32,
  });
  const plateau = new THREE.Mesh(plateauGeo, frameMat);
  plateau.rotation.y = Math.PI;
  plateau.position.set(0, h / 2 - 20, -d / 2 - 0.1);
  phone.add(plateau);
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: "#0a0d12",
    roughness: 0.05,
    clearcoat: 1,
    metalness: 0.2,
  });
  const ringMat = new THREE.MeshPhysicalMaterial({
    color: "#8a97a4",
    metalness: 1,
    roughness: 0.25,
  });
  for (const [x, y] of [
    [-w / 2 + 14, h / 2 - 12],
    [-w / 2 + 14, h / 2 - 28],
    [-w / 2 + 29, h / 2 - 20],
  ]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 2.2, 48), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-x, y, -d / 2 - 2.6);
    phone.add(ring);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 2.4, 48), lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(-x, y, -d / 2 - 2.7);
    phone.add(lens);
  }

  return { phone, screen, screenSize: { w: sw, h: sh } };
}

/**
 * A browser window floating in the studio for the website's recordings: the page (a canvas
 * texture that carries the window's own toolbar) on a rounded panel with a thin dark rim.
 */
export function buildWindow(texture, width, aspect) {
  const group = new THREE.Group();
  const h = width / aspect;
  const r = width * 0.012;
  const rim = new THREE.Mesh(
    roundedPlane(width + 2.4, h + 2.4, r + 1.2, 24),
    new THREE.MeshPhysicalMaterial({
      color: "#c9d1d9",
      metalness: 0.2,
      roughness: 0.35,
      clearcoat: 0.5,
    }),
  );
  rim.position.z = -0.4;
  group.add(rim);
  const page = new THREE.Mesh(
    roundedPlane(width, h, r, 24),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
  );
  group.add(page);
  return { group, size: { w: width, h } };
}
