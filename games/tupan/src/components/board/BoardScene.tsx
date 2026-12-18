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
      /* Peça Rei: Papagaio-Canindé esculpido estilo xadrez */
      <group position-y={.50}>
        {/* Corpo azul-cobalto */}
        <mesh castShadow position={[0, .01, -.01]}>
          <sphereGeometry args={[.165, 28, 24]} />
          <meshStandardMaterial color="#1565c0" roughness={.30} metalness={.12} />
        </mesh>
        {/* Peito amarelo-ouro vibrante */}
        <mesh castShadow position={[0, -.035, .075]}>
          <sphereGeometry args={[.125, 24, 20]} />
          <meshStandardMaterial color="#facc15" roughness={.34} />
        </mesh>
        {/* Asas abertas nas laterais */}
        <mesh castShadow position={[-.145, -.01, -.03]} rotation-z={.35} rotation-y={-.2}>
          <sphereGeometry args={[.075, 18, 16]} />
          <meshStandardMaterial color="#0284c7" roughness={.32} metalness={.1} />
        </mesh>
        <mesh castShadow position={[.145, -.01, -.03]} rotation-z={-.35} rotation-y={.2}>
          <sphereGeometry args={[.075, 18, 16]} />
          <meshStandardMaterial color="#0284c7" roughness={.32} metalness={.1} />
        </mesh>
        {/* Cauda longa atrás */}
        <mesh castShadow position={[0, -.08, -.16]} rotation-x={-.85}>
          <coneGeometry args={[.065, .24, 16]} />
          <meshStandardMaterial color="#1d4ed8" roughness={.35} />
        </mesh>
        {/* Cabeça e máscara facial */}
        <mesh castShadow position={[0, .145, .025]}>
          <sphereGeometry args={[.115, 24, 20]} />
          <meshStandardMaterial color="#0ea5e9" roughness={.32} />
        </mesh>
        <mesh castShadow position={[0, .135, .095]}>
          <sphereGeometry args={[.078, 18, 16]} />
          <meshStandardMaterial color="#fef9c3" roughness={.42} />
        </mesh>
        {/* Bico curvo de arara */}
        <mesh castShadow position={[0, .125, .175]} rotation-x={Math.PI * 0.62}>
          <coneGeometry args={[.044, .12, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={.25} metalness={.25} />
        </mesh>
        {/* Topete esmeralda */}
        <mesh castShadow position={[0, .255, .01]} rotation-x={-.25}>
          <coneGeometry args={[.052, .12, 16]} />
          <meshStandardMaterial color="#10b981" roughness={.35} />
        </mesh>
        {/* Olhos brilhantes */}
        <mesh position={[-.056, .16, .115]}>
          <sphereGeometry args={[.022, 12, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={.15} />
        </mesh>
        <mesh position={[.056, .16, .115]}>
          <sphereGeometry args={[.022, 12, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={.15} />
        </mesh>
      </group>
    ) : (
      /* Peões: Macacos esculpidos estilo xadrez */
      <group position-y={.46}>
        {/* Corpo castanho */}
        <mesh castShadow position={[0, -.02, 0]}>
          <sphereGeometry args={[.14, 24, 20]} />
          <meshStandardMaterial color="#7c4a24" roughness={.42} />
        </mesh>
        {/* Barriga clara */}
        <mesh castShadow position={[0, -.045, .068]}>
          <sphereGeometry args={[.092, 18, 16]} />
          <meshStandardMaterial color="#ead2ac" roughness={.48} />
        </mesh>
        {/* Rabinho curvado atrás */}
        <mesh castShadow position={[0, .02, -.15]} rotation-x={.55}>
          <torusGeometry args={[.07, .018, 10, 20, Math.PI * 1.25]} />
          <meshStandardMaterial color="#6b3e1d" roughness={.45} />
        </mesh>
        {/* Cabeça */}
        <mesh castShadow position={[0, .115, .015]}>
          <sphereGeometry args={[.115, 24, 20]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.4} />
        </mesh>
        {/* Focinho bege */}
        <mesh castShadow position={[0, .092, .085]}>
          <sphereGeometry args={[.074, 18, 16]} />
          <meshStandardMaterial color="#f3dcb8" roughness={.48} />
        </mesh>
        {/* Orelhas arredondadas */}
        <mesh castShadow position={[-.118, .125, .01]}>
          <sphereGeometry args={[.046, 16, 12]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.42} />
        </mesh>
        <mesh position={[-.122, .125, .028]}>
          <sphereGeometry args={[.028, 12, 10]} />
          <meshStandardMaterial color="#f3dcb8" roughness={.5} />
        </mesh>
        <mesh castShadow position={[.118, .125, .01]}>
          <sphereGeometry args={[.046, 16, 12]} />
          <meshStandardMaterial color="#8b5a2b" roughness={.42} />
        </mesh>
        <mesh position={[.122, .125, .028]}>
          <sphereGeometry args={[.028, 12, 10]} />
          <meshStandardMaterial color="#f3dcb8" roughness={.5} />
        </mesh>
        {/* Detalhe dourado no topo (peça de xadrez) */}
        <mesh castShadow position={[0, .23, .01]}>
          <sphereGeometry args={[.034, 14, 12]} />
          <meshStandardMaterial color={p.gold} roughness={.3} metalness={.4} />
        </mesh>
        {/* Olhos */}
        <mesh position={[-.044, .135, .118]}>
          <sphereGeometry args={[.019, 10, 10]} />
          <meshStandardMaterial color="#111827" roughness={.18} />
        </mesh>
        <mesh position={[.044, .135, .118]}>
          <sphereGeometry args={[.019, 10, 10]} />
          <meshStandardMaterial color="#111827" roughness={.18} />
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
