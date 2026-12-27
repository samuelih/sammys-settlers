import { artStyles, portraitUrl, useArtStyle, useLocalArt } from '../theme/art';
import { useAppearanceStore } from '../store/appearanceStore';
import { useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Dialog } from './Dialog';
import styles from './Portrait.module.css';

const roles = ['King', 'Cartographer', 'Herbalist', 'Captain', 'Merchant', 'Lighthouse keeper'];
const subjects = ['king', 'cartographer', 'herbalist', 'captain', 'merchant', 'keeper'];
const editions = ['Art Nouveau', 'Watercolor', 'Oil painting', 'Adventure comic', 'Clay'];
const defaults = [3, 0, 2, 1, 4, 5];

interface PortraitState {
  order: number[];
  choose: (seat: number, character: number) => void;
}

/** Keep one distinct portrait per seat. Preferences are local and never enter the game protocol. */
const usePortraits = create<PortraitState>()(persist((set) => ({
  order: defaults,
  choose: (seat, character) => set(state => {
    const order = [...state.order];
    const other = order.indexOf(character);
    order[other] = order[seat];
    order[seat] = character;
    return { order };
  }),
}), { name: 'settlers-portraits-v1' }));

function source(id: number, edition: number): string {
  return portraitUrl(artStyles[edition], subjects[id]);
}

export function Portrait({ seat, name, editable = false }: {
  seat: number;
  name: string;
  editable?: boolean;
}): JSX.Element {
  const { order, choose } = usePortraits();
  const managed = useAppearanceStore(state => state.serverTheme !== null);
  const edition = artStyles.indexOf(useArtStyle('portraits'));
  const [preview, setPreview] = useState<number | null>(null);
  const selected = managed ? edition : preview ?? edition;
  const current = order[seat];
  function pick(id: number): void {
    if (!managed) {
      const local = useLocalArt.getState();
      local.setArt(local.tiles, artStyles[selected]);
    }
    choose(seat, id);
    setPreview(null);
  }
  const face = <img className={styles.face} alt="" src={source(current, edition)} />;
  if (!editable) return face;
  return (
    <>
      <button type="button" className={styles.open} aria-label={`Choose portrait for ${name}`}
        title={`${roles[current]} · Change portrait`} onClick={() => setPreview(edition)}>
        {face}
      </button>
      <Dialog open={preview !== null} title={`Portrait for ${name}`} onClose={() => setPreview(null)}>
        <div className={styles.picker}>
          {managed ? <p>Server style · {editions[edition]}</p> : <label>Portrait style
            <select value={selected} onChange={e => setPreview(Number(e.target.value))}>
              {editions.map((item, i) => <option key={item} value={i}>{item}</option>)}
            </select>
          </label>}
          <div className={styles.gallery}>
            {roles.map((role, i) => (
              <button key={role} type="button" aria-pressed={i === current}
                onClick={() => pick(i)}>
                <img className={styles.face} src={source(i, selected)} alt="" />
                {role}
              </button>
            ))}
          </div>
          <p>Pick a portrait to swap it with this seat’s portrait. Only you see the swap.</p>
        </div>
      </Dialog>
    </>
  );
}
