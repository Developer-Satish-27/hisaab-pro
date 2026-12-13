import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group, Mesh } from 'three';

function RotatingLedgerArtifact() {
  const groupRef = useRef<Group>(null);
  const coinRef = useRef<Mesh>(null);

  useFrame((state, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.42;
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.08;
    }
    if (coinRef.current) {
      coinRef.current.rotation.z += delta * 0.65;
    }
  });

  return (
    <group ref={groupRef} rotation={[0.25, -0.35, 0.08]}>
      {/* Emerald Hardcover Bahi-Khata Ledger */}
      <mesh>
        <boxGeometry args={[1.65, 2.05, 0.28]} />
        <meshStandardMaterial color="#0f5132" roughness={0.38} metalness={0.18} />
      </mesh>

      {/* Cream Paper Pages Block */}
      <mesh position={[0.04, 0, 0.01]}>
        <boxGeometry args={[1.5, 1.9, 0.2]} />
        <meshStandardMaterial color="#f5efe6" roughness={0.85} metalness={0.02} />
      </mesh>

      {/* Gold Spine Accent */}
      <mesh position={[-0.76, 0, 0]}>
        <boxGeometry args={[0.16, 2.06, 0.31]} />
        <meshStandardMaterial color="#d97706" roughness={0.26} metalness={0.72} />
      </mesh>

      {/* Gold Front Cover Plaquette */}
      <mesh position={[0.08, 0.32, 0.15]}>
        <boxGeometry args={[0.88, 0.34, 0.05]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.24} metalness={0.76} />
      </mesh>

      {/* Orbiting Brass Balance Ring */}
      <mesh ref={coinRef} position={[0.92, -0.58, 0.38]} rotation={[0.45, 0.3, 0]}>
        <torusGeometry args={[0.28, 0.065, 16, 40]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.22} metalness={0.82} />
      </mesh>
    </group>
  );
}

export default function HeroLedgerCanvas() {
  return (
    <div className="h-[220px] w-full select-none" aria-hidden="true" data-testid="hero-3d-canvas">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.15, 4.1], fov: 38 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      >
        <ambientLight intensity={0.85} />
        <directionalLight position={[4, 5, 4]} intensity={1.35} color="#fffbeb" />
        <pointLight position={[-4, -2, 3]} intensity={0.75} color="#6ee7b7" />
        <RotatingLedgerArtifact />
      </Canvas>
    </div>
  );
}
