import * as THREE from "three";

/**
 * The orbit. Everything on screen is lit from the Sun direction worked out here: a circular
 * orbit well above the atmosphere, a turning Earth, and the Sun's true height for today's date.
 * The scene is the satellite's own frame: y is the direction of travel, z points away from Earth.
 */
export const ALTITUDE = 2.7; // Orbit radius, in Earth radii.
const SPEED = 90; // Simulated seconds per real second.
const PERIOD = 2 * Math.PI * Math.sqrt((ALTITUDE * 6378137) ** 3 / 3.986004418e14);
const TILT = THREE.MathUtils.degToRad(55);

export function createSim() {
  const day = (Date.now() / 86400000 + 10 - 0.5) % 365.2422;
  const height = -THREE.MathUtils.degToRad(23.44) * Math.cos((2 * Math.PI * day) / 365.2422);
  const sunSpace = new THREE.Vector3(Math.cos(height), Math.sin(height), 0);
  const r = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), node = new THREE.Vector3(), ahead = new THREE.Vector3();
  const frame = new THREE.Matrix4(), toScene = new THREE.Quaternion(), spin = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  const sun = new THREE.Vector3(), earth = new THREE.Quaternion();

  function orbit(raan: number, u: number) {
    node.set(Math.cos(raan), 0, -Math.sin(raan));
    ahead.set(-Math.sin(raan) * Math.cos(TILT), Math.sin(TILT), -Math.cos(raan) * Math.cos(TILT));
    r.copy(node).multiplyScalar(Math.cos(u)).addScaledVector(ahead, Math.sin(u));
    up.copy(node).multiplyScalar(-Math.sin(u)).addScaledVector(ahead, Math.cos(u));
    right.crossVectors(up, r);
    return sun.set(sunSpace.dot(right), sunSpace.dot(up), sunSpace.dot(r));
  }
  // Open in mid-morning light: find the orbit that puts the Sun ahead and to the right.
  const wanted = new THREE.Vector3(0.6, 0.6, 0.53).normalize();
  let best = -2, raan = 0, u0 = 0;
  for (let a = 0; a < 360; a += 3) for (let b = 0; b < 360; b += 3) {
    const k = orbit((a * Math.PI) / 180, (b * Math.PI) / 180).dot(wanted);
    if (k > best) { best = k; raan = (a * Math.PI) / 180; u0 = (b * Math.PI) / 180; }
  }
  orbit(raan, u0);
  const turn0 = Math.atan2(-r.z, r.x) + THREE.MathUtils.degToRad(88); // The Americas are below at the start.

  return {
    sun, earth, toScene,
    /** Set the scene for `t` real seconds after opening. */
    at(t: number) {
      const s = t * SPEED;
      orbit(raan, u0 + (2 * Math.PI * s) / PERIOD);
      toScene.setFromRotationMatrix(frame.makeBasis(right, up, r)).invert();
      earth.copy(toScene).multiply(spin.setFromAxisAngle(Y, turn0 + (2 * Math.PI * s) / 86164));
    },
  };
}
