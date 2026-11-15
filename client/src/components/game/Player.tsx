import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { Text } from '@react-three/drei';

export const Player: React.FC = () => {
  // Store state & selectors
  const input = useGameStore((state) => state.input);
  const cameraYaw = useGameStore((state) => state.cameraYaw);
  const playerNumber = useGameStore((state) => state.playerNumber);
  const screen = useGameStore((state) => state.screen);
  const setPlayerPosition = useGameStore((state) => state.setPlayerPosition);
  const setPlayerRotation = useGameStore((state) => state.setPlayerRotation);
  const setIsMoving = useGameStore((state) => state.setIsMoving);
  const setIsRunning = useGameStore((state) => state.setIsRunning);
  const setIsJumping = useGameStore((state) => state.setIsJumping);
  const setStamina = useGameStore((state) => state.setStamina);
  const setSpeed = useGameStore((state) => state.setSpeed);
  const setDistanceToFinish = useGameStore((state) => state.setDistanceToFinish);
  const setHasFinished = useGameStore((state) => state.setHasFinished);

  // Character hierarchy refs for procedural animations
  const playerRootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);

  // Physics simulation variables
  const position = useRef(new THREE.Vector3(0, 0, 36));
  const velocityY = useRef(0);
  const isGrounded = useRef(true);
  const currentRotation = useRef(Math.PI);
  const targetRotation = useRef(Math.PI);
  const animTime = useRef(0);
  const currentSpeed = useRef(0);

  useFrame((_, delta) => {
    if (screen !== 'playing') return;

    // Cap delta to prevent tunneling during lag spikes
    const dt = Math.min(delta, 0.05);

    // 1. Calculate direction vector from Keyboard and Mobile inputs
    let moveForward = 0;
    let moveRight = 0;

    if (input.forward) moveForward += 1;
    if (input.backward) moveForward -= 1;
    if (input.right) moveRight += 1;
    if (input.left) moveRight -= 1;

    // Add mobile virtual joystick input
    if (input.joystickY !== 0 || input.joystickX !== 0) {
      moveForward += input.joystickY;
      moveRight += input.joystickX;
    }

    const inputLength = Math.hypot(moveForward, moveRight);
    const hasMoveInput = inputLength > 0.1;

    // 2. Sprint and Stamina System
    const currentStamina = useGameStore.getState().stamina;
    const canSprint = input.sprint && currentStamina > 5 && hasMoveInput;
    let targetMoveSpeed = 0;

    if (hasMoveInput) {
      if (canSprint) {
        targetMoveSpeed = 10.5; // Sprint speed
        setStamina((prev) => Math.max(0, prev - 24 * dt));
      } else {
        targetMoveSpeed = 5.2; // Jog/walk speed
        setStamina((prev) => Math.min(100, prev + 12 * dt));
      }
    } else {
      // Regenerate stamina when standing still
      setStamina((prev) => Math.min(100, prev + 18 * dt));
    }

    // Smooth speed acceleration / deceleration
    currentSpeed.current = THREE.MathUtils.lerp(currentSpeed.current, targetMoveSpeed, 14 * dt);
    setSpeed(currentSpeed.current);
    setIsMoving(currentSpeed.current > 0.2);
    setIsRunning(canSprint && currentSpeed.current > 6.0);

    // 3. World Movement Vector Calculation relative to Camera Yaw
    if (hasMoveInput) {
      const normForward = moveForward / inputLength;
      const normRight = moveRight / inputLength;

      // Forward vector based on camera yaw
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      // Right vector
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      const dirX = forwardX * normForward + rightX * normRight;
      const dirZ = forwardZ * normForward + rightZ * normRight;

      position.current.x += dirX * currentSpeed.current * dt;
      position.current.z += dirZ * currentSpeed.current * dt;

      // Compute facing rotation towards movement direction
      targetRotation.current = Math.atan2(dirX, dirZ);
    }

    // Smooth character rotation slerp
    let diff = targetRotation.current - currentRotation.current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentRotation.current += diff * Math.min(1, 14 * dt);

    // 4. Jump & Gravity Simulation
    if (input.jump && isGrounded.current) {
      velocityY.current = 7.8; // Vertical impulse
      isGrounded.current = false;
      setIsJumping(true);
    }

    if (!isGrounded.current) {
      velocityY.current -= 22.0 * dt; // Gravity
      position.current.y += velocityY.current * dt;

      if (position.current.y <= 0) {
        position.current.y = 0;
        velocityY.current = 0;
        isGrounded.current = true;
        setIsJumping(false);
      }
    }

    // 5. Arena Boundary Collisions (Keep within arena walls)
    // Arena field: X in [-17.5, 17.5], Z in [-43.5, 41.0]
    position.current.x = THREE.MathUtils.clamp(position.current.x, -17.2, 17.2);
    position.current.z = THREE.MathUtils.clamp(position.current.z, -43.2, 40.5);

    // 6. Update Transform
    if (playerRootRef.current) {
      playerRootRef.current.position.copy(position.current);
    }
    if (bodyRef.current) {
      bodyRef.current.rotation.y = currentRotation.current;
    }

    // Sync to store
    setPlayerPosition([position.current.x, position.current.y, position.current.z]);
    setPlayerRotation(currentRotation.current);

    // Distance to finish line (Finish line is at Z = -32)
    const dist = Math.max(0, position.current.z - (-32));
    setDistanceToFinish(dist);

    // Check if player reached the safe finish zone
    if (position.current.z <= -32) {
      setHasFinished(true);
    }

    // 7. Procedural Animations (Idle, Walk, Sprint, Jump)
    if (isGrounded.current) {
      if (currentSpeed.current > 0.2) {
        // Moving animation cycle
        const strideFrequency = canSprint ? 18.0 : 10.0;
        animTime.current += dt * strideFrequency;

        const legSwing = Math.sin(animTime.current);
        const maxLegAngle = canSprint ? 0.85 : 0.55;
        const maxArmAngle = canSprint ? 0.9 : 0.55;

        // Alternating leg swing
        if (leftLegRef.current) leftLegRef.current.rotation.x = legSwing * maxLegAngle;
        if (rightLegRef.current) rightLegRef.current.rotation.x = -legSwing * maxLegAngle;

        // Opposing arm swing
        if (leftArmRef.current) leftArmRef.current.rotation.x = -legSwing * maxArmAngle;
        if (rightArmRef.current) rightArmRef.current.rotation.x = legSwing * maxArmAngle;

        // Forward torso lean into sprint
        if (torsoRef.current) {
          const forwardLean = canSprint ? 0.25 : 0.12;
          torsoRef.current.rotation.x = forwardLean;
          torsoRef.current.position.y = 1.05 + Math.abs(Math.sin(animTime.current)) * 0.08;
        }
      } else {
        // Idle animation: breathing bob & subtle arm sway
        animTime.current += dt * 3.0;
        const breathBob = Math.sin(animTime.current) * 0.03;

        if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
        if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
        if (leftArmRef.current) leftArmRef.current.rotation.x = Math.sin(animTime.current * 0.5) * 0.08;
        if (rightArmRef.current) rightArmRef.current.rotation.x = -Math.sin(animTime.current * 0.5) * 0.08;

        if (torsoRef.current) {
          torsoRef.current.rotation.x = 0;
          torsoRef.current.position.y = 1.05 + breathBob;
        }
      }
    } else {
      // In-air jump pose (tucked legs, flared arms)
      if (leftLegRef.current) leftLegRef.current.rotation.x = -0.45;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -0.55;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -0.7;
      if (rightArmRef.current) rightArmRef.current.rotation.x = -0.7;
      if (torsoRef.current) {
        torsoRef.current.rotation.x = -0.15;
        torsoRef.current.position.y = 1.05;
      }
    }
  });

  return (
    <group ref={playerRootRef} position={[0, 0, 36]}>
      {/* Dynamic Player Shadow Disk on Ground for Crisp Visual Grounding */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.45} transparent />
      </mesh>

      {/* Rotating Body Wrapper */}
      <group ref={bodyRef}>
        {/* 1. Torso & Upper Body */}
        <group ref={torsoRef} position={[0, 1.05, 0]}>
          {/* Main Contestant Tracksuit Jacket (Teal-Green) */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.65, 0.36]} />
            <meshStandardMaterial color="#0d5c48" roughness={0.7} metalness={0.1} />
          </mesh>

          {/* White Center Zipper Stripe */}
          <mesh position={[0, 0, 0.185]}>
            <planeGeometry args={[0.06, 0.64]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
          </mesh>

          {/* White Shoulder/Arm Trim Stripes */}
          <mesh position={[-0.315, 0, 0]}>
            <boxGeometry args={[0.02, 0.64, 0.1]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
          </mesh>
          <mesh position={[0.315, 0, 0]}>
            <boxGeometry args={[0.02, 0.64, 0.1]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
          </mesh>

          {/* Front Contestant Number Badge */}
          <mesh position={[0.15, 0.12, 0.186]}>
            <planeGeometry args={[0.22, 0.14]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          <Text
            position={[0.15, 0.12, 0.188]}
            fontSize={0.08}
            color="#0f172a"
            anchorX="center"
            anchorY="middle"
          >
            {String(playerNumber).padStart(3, '0')}
          </Text>

          {/* Back Contestant Number Badge */}
          <mesh position={[0, 0.1, -0.186]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.34, 0.22]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.4} />
          </mesh>
          <Text
            position={[0, 0.1, -0.188]}
            rotation={[0, Math.PI, 0]}
            fontSize={0.13}
            color="#0f172a"
            anchorX="center"
            anchorY="middle"
          >
            {String(playerNumber).padStart(3, '0')}
          </Text>

          {/* Neck Collar */}
          <mesh position={[0, 0.36, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.16, 0.12, 12]} />
            <meshStandardMaterial color="#e0a97c" roughness={0.6} />
          </mesh>

          {/* Head & Hair */}
          <group ref={headRef} position={[0, 0.54, 0]}>
            {/* Face */}
            <mesh castShadow>
              <sphereGeometry args={[0.22, 16, 16]} />
              <meshStandardMaterial color="#e0a97c" roughness={0.6} />
            </mesh>
            {/* Hair */}
            <mesh position={[0, 0.08, -0.04]} castShadow>
              <sphereGeometry args={[0.23, 16, 16]} />
              <meshStandardMaterial color="#171717" roughness={0.8} />
            </mesh>
          </group>

          {/* Left Arm Hierarchy */}
          <group ref={leftArmRef} position={[-0.4, 0.22, 0]}>
            {/* Upper Sleeve */}
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 8, 8]} />
              <meshStandardMaterial color="#0d5c48" roughness={0.7} />
            </mesh>
            {/* Hand */}
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 8, 8]} />
              <meshStandardMaterial color="#e0a97c" roughness={0.6} />
            </mesh>
          </group>

          {/* Right Arm Hierarchy */}
          <group ref={rightArmRef} position={[0.4, 0.22, 0]}>
            {/* Upper Sleeve */}
            <mesh position={[0, -0.22, 0]} castShadow>
              <capsuleGeometry args={[0.1, 0.35, 8, 8]} />
              <meshStandardMaterial color="#0d5c48" roughness={0.7} />
            </mesh>
            {/* Hand */}
            <mesh position={[0, -0.46, 0]} castShadow>
              <sphereGeometry args={[0.08, 8, 8]} />
              <meshStandardMaterial color="#e0a97c" roughness={0.6} />
            </mesh>
          </group>
        </group>

        {/* 2. Pelvis / Hips */}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[0.54, 0.22, 0.32]} />
          <meshStandardMaterial color="#0b4839" roughness={0.7} />
        </mesh>

        {/* 3. Left Leg Hierarchy */}
        <group ref={leftLegRef} position={[-0.18, 0.65, 0]}>
          {/* Tracksuit Leg */}
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.09, 0.58, 10]} />
            <meshStandardMaterial color="#0d5c48" roughness={0.7} />
          </mesh>
          {/* White Sneaker */}
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        </group>

        {/* 4. Right Leg Hierarchy */}
        <group ref={rightLegRef} position={[0.18, 0.65, 0]}>
          {/* Tracksuit Leg */}
          <mesh position={[0, -0.3, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.09, 0.58, 10]} />
            <meshStandardMaterial color="#0d5c48" roughness={0.7} />
          </mesh>
          {/* White Sneaker */}
          <mesh position={[0, -0.6, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.12, 0.3]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        </group>
      </group>
    </group>
  );
};
