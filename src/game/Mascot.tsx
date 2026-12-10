import { Bit } from './Voxel.tsx';

/** Bit, the site's mascot, as a 3D voxel figure. `cool` drops the pixel shades on (the deal-with-it meme). */
export function Mascot({ size = 96, cool = false, say }: { size?: number; cool?: boolean; say?: string }) {
  return <Bit size={size} cool={cool} say={say} />;
}
