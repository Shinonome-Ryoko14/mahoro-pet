import { useEffect, useState } from 'react';
import type { PetStageHandle } from '@mahoro/pet-ui';

type Controls = NonNullable<ReturnType<PetStageHandle['preview']>>;
interface Props {
  model: Controls;
  close: () => void;
}

export function MotionLab({ model, close }: Props) {
  const [options] = useState(() => model.previewOptions());
  const [motion, setMotion] = useState(options?.motions[0] ?? '');
  const [face, setFace] = useState('');
  const [weight, setWeight] = useState(0.8);
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const parameter = options?.parameters[index];
  useEffect(() => () => model.endPreview(), [model]);
  if (!options) return null;
  const reset = () => {
    model.endPreview();
    setFace('');
    setWeight(0.8);
    setValues({});
    setError('');
  };
  const play = async () => {
    setError('');
    if (!(await model.previewMotion(motion))) setError('当前动作无法加载');
  };
  function changeParameter(value: number | null) {
    if (!parameter) return;
    const next = { ...values };
    if (value === null) delete next[parameter.id];
    else next[parameter.id] = value;
    model.previewParameter(parameter.id, value);
    setValues(next);
  }
  return (
    <aside className="motion-lab" aria-label="动作实验室">
      <header>
        <strong>动作实验室</strong>
        <button onClick={reset}>全部复位</button>
        <button aria-label="关闭预览" onClick={close}>
          ×
        </button>
      </header>
      <div>
        <label htmlFor="lab-motion">动作</label>
        <select id="lab-motion" value={motion} onChange={(e) => setMotion(e.target.value)}>
          {options.motions.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button disabled={!motion} onClick={() => void play()}>
          播放
        </button>
      </div>
      <div>
        <label htmlFor="lab-face">表情</label>
        <select
          id="lab-face"
          value={face}
          onChange={(e) => {
            setFace(e.target.value);
            model.previewExpression(e.target.value, weight);
          }}
        >
          <option disabled value="">
            选择表情
          </option>
          {options.expressions.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="lab-weight">强度</label>
        <input
          id="lab-weight"
          type="range"
          disabled={!face}
          min={0}
          max={1}
          step={0.01}
          value={weight}
          onChange={(e) => {
            setWeight(e.target.valueAsNumber);
            model.previewExpression(face, e.target.valueAsNumber);
          }}
        />
        <output>{Math.round(weight * 100)}%</output>
      </div>
      {parameter && (
        <>
          <div>
            <label htmlFor="lab-parameter">参数</label>
            <select
              id="lab-parameter"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {options.parameters.map((p, i) => (
                <option key={p.id} value={i}>
                  {values[p.id] !== undefined ? '● ' : ''}
                  {p.id}
                </option>
              ))}
            </select>
            <button onClick={() => changeParameter(null)}>释放</button>
          </div>
          <div>
            <input
              type="range"
              aria-label="参数值"
              min={parameter.min}
              max={parameter.max}
              step={(parameter.max - parameter.min) / 200 || 0.01}
              value={values[parameter.id] ?? parameter.value}
              onChange={(e) => changeParameter(e.target.valueAsNumber)}
            />
            <output>{(values[parameter.id] ?? parameter.value).toFixed(2)}</output>
          </div>
        </>
      )}
      <small>{error || '● 为已锁定参数，关闭后恢复自动控制。'}</small>
    </aside>
  );
}
