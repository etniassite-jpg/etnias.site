import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Environment, Lightformer, OrthographicCamera, RoundedBox } from "@react-three/drei";
import { Group, MathUtils, type CanvasTexture } from "three";
import { NODE_POS } from "@/lib/game/adugo";
import { createTokenTexture, createWoodTexture, readBoardPalette, type BoardPalette } from "./materials";

export interface SceneProps {
  board: Array<null | "O" | "C">;
  selected: number | null;
  targets: number[];
  lastMove: { from: number; to: number } | null;
  canPlay: boolean;
  overhead: boolean;
  onNode: (index: number) => void;
  onReady: () => void;
}
interface Materials { palette: BoardPalette; wood: CanvasTexture; jaguar: CanvasTexture; dog: CanvasTexture }
const at = (idx: number): [number, number] => [(NODE_POS[idx].x - 300) / 100, (NODE_POS[idx].y - 340) / 100];

function Camera({ overhead }: { overhead: boolean }) {
  const camera = useRef<import("three").OrthographicCamera>(null);
  const size = useThree(s => s.size);
  useEffect(() => {
    if (!camera.current) return;
    camera.current.position.set(0, overhead ? 14 : 10.5, overhead ? .01 : 7.4);
    camera.current.lookAt(0, 0, 0);
    camera.current.updateProjectionMatrix();
  }, [overhead]);
  return <OrthographicCamera ref={camera} makeDefault position={[0, 10.5, 7.4]} zoom={Math.min(size.width / 7.2, size.height / 8.2)} near={.1} far={60} />;
}

function Token({ index, jaguar, selected, lastFrom, materials }: { index: number; jaguar: boolean; selected: boolean; lastFrom: number | null; materials: Materials }) {
  const ref = useRef<Group>(null);
  const [x, z] = at(index);
  const [startX, startZ] = at(lastFrom ?? index);
  const reduced = useRef(false);
  useEffect(() => { reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches; }, []);
  useFrame((_, delta) => {
    const group = ref.current;
    if (!group) return;
    const t = reduced.current ? 1 : 1 - Math.exp(-13 * Math.min(delta, .05));
    group.position.x = MathUtils.lerp(group.position.x, x, t);
    group.position.z = MathUtils.lerp(group.position.z, z, t);
    group.position.y = MathUtils.lerp(group.position.y, selected ? .28 : .03, t);
  });
  const p = materials.palette;
  const baseColor = jaguar ? p.gold : p.ivory;
  const trimColor = jaguar ? "#1d70b8" : p.edge;
  return <group ref={ref} position={[startX, .03, startZ]}>
    {/* Base torneada estilo peça de xadrez */}
    <mesh castShadow receiveShadow position-y={.045}>
      <cylinderGeometry args={[.26, .30, .09, 32]} />
      <meshStandardMaterial color={baseColor} roughness={.35} metalness={jaguar ? .38 : .08} />
    </mesh>
    <mesh castShadow position-y={.115}>
      <cylinderGeometry args={[.20, .25, .06, 32]} />
      <meshStandardMaterial color={trimColor} roughness={.38} metalness={jaguar ? .28 : .12} />
    </mesh>
    <mesh castShadow position-y={.255}>
      <cylinderGeometry args={[.105, .185, .23, 32]} />
      <meshStandardMaterial color={baseColor} roughness={.34} metalness={jaguar ? .35 : .06} />
    </mesh>
    <mesh rotation-x={Math.PI / 2} position-y={.365}>
      <torusGeometry args={[.125, .022, 10, 32]} />
      <meshStandardMaterial color={jaguar ? p.gold : p.edge} metalness={.45} roughness={.28} />
    </mesh>
    {jaguar ? (
      /* Peça Rei: Papagaio-Canindé */
      <group position-y={.49}>
        <mesh castShadow position={[0, -.04, .045]}>
          <sphereGeometry args={[.125, 24, 20]} />
          <meshStandardMaterial color="#facc15" roughness={.38} />
        </mesh>
        <mesh castShadow position={[0, .04, 0]}>
          <sphereGeometry args={[.155, 28, 24]} />
          <meshStandardMaterial color="#1d70b8" roughness={.35} />
        </mesh>
        <mesh castShadow position={[0, .035, .105]}>
          <sphereGeometry args={[.105, 20, 16]} />
          <meshStandardMaterial color="#fef3c7" roughness={.45} />
        </mesh>
        <mesh castShadow position={[0, .02, .19]} rotation-x={Math.PI * 0.58}>
          <coneGeometry args={[.045, .12, 16]} />
          <meshStandardMaterial color="#1f2937" roughness={.3} metalness={.2} />
        </mesh>
        <mesh castShadow position={[0, .20, -.02]} rotation-x={-.22}>
          <coneGeometry args={[.055, .13, 16]} />
          <meshStandardMaterial color="#10b981" roughness={.4} />
        </mesh>
        <mesh position={[-.068, .06, .125]}>
          <sphereGeometry args={[.024, 12, 12]} />
          <meshStandardMaterial color="#111827" roughness={.2} />
        </mesh>
        <mesh position={[.068, .06, .125]}>
          <sphereGeometry args={[.024, 12, 12]} />
          <meshStandardMaterial color="#111827" roughness={.2} />
        </mesh>
      </group>
    ) : (
      /* Peões: Macacos */
      <group position-y={.46}>
        <mesh castShadow>
          <sphereGeometry args={[.14, 24, 20]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.45} />
        </mesh>
        <mesh castShadow position={[0, -.025, .072]}>
          <sphereGeometry args={[.092, 20, 16]} />
          <meshStandardMaterial color="#e7c89c" roughness={.5} />
        </mesh>
        <mesh castShadow position={[-.135, .02, 0]}>
          <sphereGeometry args={[.052, 16, 12]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.45} />
        </mesh>
        <mesh castShadow position={[.135, .02, 0]}>
          <sphereGeometry args={[.052, 16, 12]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.45} />
        </mesh>
        <mesh position={[-.048, .03, .125]}>
          <sphereGeometry args={[.02, 10, 10]} />
          <meshStandardMaterial color="#111827" roughness={.2} />
        </mesh>
        <mesh position={[.048, .03, .125]}>
          <sphereGeometry args={[.02, 10, 10]} />
          <meshStandardMaterial color="#111827" roughness={.2} />
        </mesh>
      </group>
    )}
  </group>;
}

function Scene({ materials, ...props }: SceneProps & { materials: Materials }) {
  const { palette: p } = materials;
  const ready = useRef(false);
  useFrame(() => { if (!ready.current) { ready.current = true; props.onReady(); } });
  const targets = useMemo(() => new Set(props.targets), [props.targets]);
  const click = (event: ThreeEvent<MouseEvent>, index: number) => { event.stopPropagation(); props.onNode(index); };
  return <>
    <Camera overhead={props.overhead} />
    <ambientLight intensity={.65} />
    <directionalLight position={[-3, 8, -4]} intensity={3} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={5} shadow-camera-bottom={-5} shadow-normalBias={.035} />
    <Environment resolution={64} frames={1}>
      <Lightformer intensity={2} color={p.light} position={[0, 5, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      <Lightformer intensity={1.5} color={p.accent} position={[4, 2, -2]} rotation-y={-Math.PI / 2} scale={[6, 3, 1]} />
    </Environment>
    <RoundedBox args={[6.32, .27, 7.72]} radius={.1} smoothness={3} position-y={-.18} castShadow receiveShadow>
      <meshStandardMaterial color={p.edge} roughness={.48} />
    </RoundedBox>
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[6.2, 7.6]} />
      <meshStandardMaterial map={materials.wood} roughness={.72} />
    </mesh>
    {NODE_POS.map((_, index) => {
      const [x, z] = at(index);
      const piece = props.board[index];
      const highlighted = props.selected === index || targets.has(index) || props.lastMove?.to === index;
      return <group key={piece === "O" ? "jaguar" : `node-${index}`}>
        {highlighted && <mesh position={[x, .019, z]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[piece ? .31 : .14, piece ? .36 : .21, 40]} />
          <meshBasicMaterial color={props.selected === index ? p.selected : p.accent} />
        </mesh>}
        {piece && <Token index={index} jaguar={piece === "O"} selected={props.selected === index} materials={materials} lastFrom={props.lastMove?.to === index ? props.lastMove.from : null} />}
        <mesh position={[x, .06, z]} onClick={event => click(event, index)} onPointerOver={event => { event.stopPropagation(); if (props.canPlay) document.body.style.cursor = "pointer"; }} onPointerOut={() => { document.body.style.cursor = ""; }}>
          <cylinderGeometry args={[.44, .44, .65, 12]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>;
    })}
  </>;
}

export default function BoardScene(props: SceneProps) {
  const [materials, setMaterials] = useState<Materials | null>(null);
  useEffect(() => {
    const palette = readBoardPalette();
    const wood = createWoodTexture(palette), jaguar = createTokenTexture(palette, true), dog = createTokenTexture(palette, false);
    setMaterials({ palette, wood, jaguar, dog });
    return () => { wood.dispose(); jaguar.dispose(); dog.dispose(); document.body.style.cursor = ""; };
  }, []);
  if (!materials) return null;
  return <Canvas shadows dpr={[1, 1.5]} gl={{ alpha: true, antialias: true }} camera={{ position: [0, 10.5, 7.4] }}><Scene {...props} materials={materials} /></Canvas>;
}
