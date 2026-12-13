import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';

function RotatingLedgerArtifact() {
  const spinGroupRef = useRef<Group>(null);
  const floatGroupRef = useRef<Group>(null);
  const haloRef = useRef<Mesh>(null);
  const shadowRef = useRef<Mesh>(null);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const floatY = Math.sin(t * 1.55) * 0.14;

    if (floatGroupRef.current) {
      floatGroupRef.current.position.y = floatY + 0.08;
      floatGroupRef.current.rotation.z = Math.sin(t * 0.85) * 0.05 - 0.06;
    }
    if (spinGroupRef.current) {
      // Continuous smooth 360-degree rounds
      spinGroupRef.current.rotation.y += delta * 0.68;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z -= delta * 0.55;
    }
    if (shadowRef.current) {
      const s = 1 - floatY * 0.9;
      shadowRef.current.scale.set(s, s * 0.35, 1);
    }
  });

  return (
    <group>
      {/* Floating & Tilted Exhibition Pose */}
      <group ref={floatGroupRef} rotation={[0.24, 0, -0.06]}>
        {/* Continuously Rotating 3D Bahi-Khata Book */}
        <group ref={spinGroupRef}>
          {/* Front Hardcover (Emerald Bahi-Khata Leather) */}
          <mesh position={[0.04, 0, 0.14]}>
            <boxGeometry args={[1.64, 2.08, 0.06]} />
            <meshStandardMaterial color="#0f5132" roughness={0.36} metalness={0.22} />
          </mesh>

          {/* Back Hardcover */}
          <mesh position={[0.04, 0, -0.14]}>
            <boxGeometry args={[1.64, 2.08, 0.06]} />
            <meshStandardMaterial color="#0b3d25" roughness={0.42} metalness={0.18} />
          </mesh>

          {/* Thick Cream Ledger Pages Block */}
          <mesh position={[0.07, 0, 0]}>
            <boxGeometry args={[1.5, 1.94, 0.22]} />
            <meshStandardMaterial color="#f5efe6" roughness={0.86} metalness={0.02} />
          </mesh>

          {/* Rounded Gold Spine */}
          <mesh position={[-0.76, 0, 0]}>
            <cylinderGeometry args={[0.17, 0.17, 2.09, 20]} />
            <meshStandardMaterial color="#b45309" roughness={0.28} metalness={0.68} />
          </mesh>

          {/* Raised Gold Spine Bands (4 Ribs) */}
          {([-0.68, -0.24, 0.24, 0.68] as const).map((yPos) => (
            <mesh key={yPos} position={[-0.76, yPos, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.165, 0.022, 10, 24]} />
              <meshStandardMaterial color="#fbbf24" roughness={0.22} metalness={0.84} />
            </mesh>
          ))}

          {/* Front Embossed Brass Frame Border */}
          <mesh position={[0.08, 0.34, 0.18]}>
            <boxGeometry args={[0.92, 0.38, 0.03]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.22} metalness={0.78} />
          </mesh>
          <mesh position={[0.08, 0.34, 0.198]}>
            <boxGeometry args={[0.78, 0.24, 0.015]} />
            <meshStandardMaterial color="#0b3d25" roughness={0.4} metalness={0.2} />
          </mesh>

          {/* Brass Cover Emblem Disc */}
          <mesh position={[0.08, -0.32, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.03, 28]} />
            <meshStandardMaterial color="#fbbf24" roughness={0.22} metalness={0.85} />
          </mesh>

          {/* Gold Bookmark Ribbon Extending Below Pages */}
          <mesh position={[0.32, -1.16, 0.02]} rotation={[0.06, 0, 0.08]}>
            <boxGeometry args={[0.12, 0.42, 0.018]} />
            <meshStandardMaterial color="#d97706" roughness={0.35} metalness={0.45} />
          </mesh>
        </group>

        {/* Orbiting Balance Halo Ring */}
        <mesh ref={haloRef} rotation={[1.28, 0.22, 0]}>
          <torusGeometry args={[1.38, 0.026, 12, 64]} />
          <meshStandardMaterial color="#fbbf24" roughness={0.2} metalness={0.86} />
        </mesh>
      </group>

      {/* Soft Floating Floor Shadow */}
      <mesh ref={shadowRef} position={[0, -1.32, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.95, 32]} />
        <meshBasicMaterial color="#052e16" transparent opacity={0.24} />
      </mesh>
    </group>
  );
}

export default function HeroLedgerCanvas() {
  return (
    <div className="h-[235px] w-full select-none" aria-hidden="true" data-testid="hero-3d-canvas">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.12, 4.35], fov: 38 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      >
        <ambientLight intensity={0.9} />
        <directionalLight position={[4, 5, 4]} intensity={1.4} color="#fffbeb" />
        <pointLight position={[-4, -2, 3]} intensity={0.8} color="#6ee7b7" />
        <RotatingLedgerArtifact />
      </Canvas>
    </div>
  );
}
