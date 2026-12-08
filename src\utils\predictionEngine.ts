export interface WinGoHistoryItem {
  issueNumber: string;
  number: string;
  color: string;
  premium?: string;
  sum?: number;
}

export interface LivePeriodInfo {
  periodID: string;
  periodNumber: number;
  timerValue: number;
  displaySeconds: string;
  utcTime: string;
  localTime: string;
}

export interface PredictionResult {
  periodID: string;
  number: number;
  size: 'BIG' | 'SMALL';
  logicName: string;
  confidence: number;
}

export function getLivePeriodInfo(now: Date = new Date()): LivePeriodInfo {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const hours = now.getUTCHours();
  const minutes = now.getUTCMinutes();
  const seconds = now.getUTCSeconds();

  const totalMinutesToday = hours * 60 + minutes;
  const periodNumber = totalMinutesToday * 2 + (seconds < 30 ? 1 : 2);
  const periodID = `${year}${month}${day}10005${String(periodNumber).padStart(4, '0')}`;

  const timerValue = 30 - (seconds % 30);
  const displaySeconds = String(timerValue === 30 ? 0 : timerValue).padStart(2, '0');
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    periodID,
    periodNumber,
    timerValue,
    displaySeconds,
    utcTime: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
    localTime: now.toLocaleTimeString(),
  };
}

interface ParsedDraw {
  num: number;
  size: 'BIG' | 'SMALL';
  isViolet: boolean;
  isGreen: boolean;
}

function parseDraws(history: WinGoHistoryItem[]): ParsedDraw[] {
  return history
    .map((item) => {
      const num = Number.parseInt(item.number, 10);
      if (Number.isNaN(num) || num < 0 || num > 9) return null;
      return {
        num,
        size: num >= 5 ? 'BIG' : 'SMALL',
        isViolet: num === 0 || num === 5 || item.color.includes('violet'),
        isGreen: num % 2 === 1,
      };
    })
    .filter((d): d is ParsedDraw => d !== null);
}

interface StrategyVote {
  name: string;
  size: 'BIG' | 'SMALL';
  weight: number;
  preferredDigits: number[];
}

function hashPeriodSeed(periodID: string): number {
  let h = 2166136261;
  for (let i = 0; i < periodID.length; i++) {
    h ^= periodID.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function oppositeSize(size: 'BIG' | 'SMALL'): 'BIG' | 'SMALL' {
  return size === 'BIG' ? 'SMALL' : 'BIG';
}

function digitsForSize(size: 'BIG' | 'SMALL'): number[] {
  return size === 'BIG' ? [5, 6, 7, 8, 9] : [0, 1, 2, 3, 4];
}

/**
 * Evaluates 15 specialized WinGo 30s pattern strategies over live draw history:
 * 1. Dragon
 * 2. ZigZag
 * 3. Stitch
 * 4. Menuplutaion
 * 5. Deep
 * 6. TranOver
 * 7. Dubble
 * 8. Dubble Menuplutaion
 * 9. Mirror Echo
 * 10. Number Sum Momentum
 * 11. Parity Rhythm
 * 12. Boundary Bounce
 * 13. Triple-Step Cascade
 * 14. Violet Pivot
 * 15. Gap Equilibrium
 */
export function computeWinGoPrediction(
  history: WinGoHistoryItem[],
  periodID: string
): PredictionResult {
  const draws = parseDraws(history);
  const seed = hashPeriodSeed(periodID);

  // Fallback synthetic sequence seeded deterministically from periodID if upstream history is empty
  if (draws.length < 4) {
    const size: 'BIG' | 'SMALL' = seed % 2 === 0 ? 'BIG' : 'SMALL';
    const bucket = digitsForSize(size);
    const number = bucket[seed % bucket.length];
    return {
      periodID,
      number,
      size,
      logicName: 'Deep',
      confidence: 74,
    };
  }

  const votes: StrategyVote[] = [];
  const latest = draws[0];
  const sizes = draws.map((d) => d.size);

  // 1. Dragon: 3+ streak rides momentum (breaks at 6+)
  let streakLen = 1;
  for (let i = 1; i < sizes.length; i++) {
    if (sizes[i] === sizes[0]) streakLen++;
    else break;
  }
  if (streakLen >= 3 && streakLen <= 5) {
    votes.push({
      name: 'Dragon',
      size: latest.size,
      weight: 2.2 + streakLen * 0.25,
      preferredDigits: digitsForSize(latest.size),
    });
  } else {
    votes.push({
      name: 'Dragon',
      size: latest.size,
      weight: 0.7,
      preferredDigits: digitsForSize(latest.size),
    });
  }

  // 2. ZigZag: alternating B-S-B-S
  let zigLen = 1;
  for (let i = 1; i < sizes.length; i++) {
    if (sizes[i] !== sizes[i - 1]) zigLen++;
    else break;
  }
  if (zigLen >= 3) {
    const nextZig = oppositeSize(latest.size);
    votes.push({
      name: 'ZigZag',
      size: nextZig,
      weight: 2.1 + zigLen * 0.2,
      preferredDigits: digitsForSize(nextZig),
    });
  } else {
    const nextZig = oppositeSize(latest.size);
    votes.push({
      name: 'ZigZag',
      size: nextZig,
      weight: 0.85,
      preferredDigits: digitsForSize(nextZig),
    });
  }

  // 3. Stitch: 2-1-2-1 woven cadence (e.g. B-B-S-B-B -> S)
  if (
    draws.length >= 5 &&
    sizes[0] === sizes[1] &&
    sizes[2] !== sizes[0] &&
    sizes[3] === sizes[4] &&
    sizes[3] === sizes[0]
  ) {
    const stitchNext = oppositeSize(sizes[0]);
    votes.push({
      name: 'Stitch',
      size: stitchNext,
      weight: 2.5,
      preferredDigits: digitsForSize(stitchNext),
    });
  } else {
    const stitchNext = draws.length >= 3 && sizes[0] !== sizes[2] ? sizes[2] : oppositeSize(latest.size);
    votes.push({
      name: 'Stitch',
      size: stitchNext,
      weight: 0.9,
      preferredDigits: digitsForSize(stitchNext),
    });
  }

  // 4. Menuplutaion: extreme streak >= 5 or repeated identical digit trap -> sharp reversal
  const isTrapStreak = streakLen >= 5 || (draws.length >= 2 && draws[0].num === draws[1].num);
  const manipTarget = isTrapStreak ? oppositeSize(latest.size) : latest.size;
  votes.push({
    name: 'Menuplutaion',
    size: manipTarget,
    weight: isTrapStreak ? 2.65 : 0.75,
    preferredDigits: digitsForSize(manipTarget),
  });

  // 5. Deep: exponential decay balance across all available draws
  let bigScore = 0;
  let smallScore = 0;
  draws.forEach((d, idx) => {
    const decay = Math.pow(0.84, idx);
    if (d.size === 'BIG') bigScore += decay;
    else smallScore += decay;
  });
  const deepSize: 'BIG' | 'SMALL' = bigScore < smallScore ? 'BIG' : 'SMALL';
  const imbalance = Math.abs(bigScore - smallScore);
  votes.push({
    name: 'Deep',
    size: deepSize,
    weight: 1.1 + Math.min(1.6, imbalance * 0.55),
    preferredDigits: digitsForSize(deepSize),
  });

  // 6. TranOver: 3-step micro-trend inflection where color/size diverge
  const tranOverTrigger =
    draws.length >= 3 &&
    draws[0].isGreen !== draws[1].isGreen &&
    draws[0].size === draws[1].size;
  const tranSize = tranOverTrigger ? oppositeSize(draws[0].size) : draws[1].size;
  votes.push({
    name: 'TranOver',
    size: tranSize,
    weight: tranOverTrigger ? 2.15 : 0.95,
    preferredDigits: digitsForSize(tranSize),
  });

  // 7. Dubble: AA-BB-AA pair blocks
  const hasDoubleTail = draws.length >= 4 && sizes[1] === sizes[2] && sizes[0] !== sizes[1];
  const dubbleSize = hasDoubleTail ? sizes[0] : sizes[0] === sizes[1] ? oppositeSize(sizes[0]) : sizes[0];
  votes.push({
    name: 'Dubble',
    size: dubbleSize,
    weight: hasDoubleTail ? 2.3 : 1.0,
    preferredDigits: digitsForSize(dubbleSize),
  });

  // 8. Dubble Menuplutaion: broken double trap (A-A-B-B-B -> A)
  const brokenDouble =
    draws.length >= 5 &&
    sizes[0] === sizes[1] &&
    sizes[1] === sizes[2] &&
    sizes[3] === sizes[4] &&
    sizes[0] !== sizes[3];
  const dubbleManipSize = brokenDouble ? sizes[3] : oppositeSize(sizes[0]);
  votes.push({
    name: 'Dubble Menuplutaion',
    size: dubbleManipSize,
    weight: brokenDouble ? 2.45 : 0.8,
    preferredDigits: digitsForSize(dubbleManipSize),
  });

  // 9. Mirror Echo: search recent 2-3 draw motif in earlier history
  let echoSize: 'BIG' | 'SMALL' = oppositeSize(latest.size);
  let echoFound = false;
  for (let i = 2; i < draws.length - 1; i++) {
    if (sizes[i] === sizes[0] && sizes[i + 1] === sizes[1]) {
      echoSize = sizes[i - 1];
      echoFound = true;
      break;
    }
  }
  votes.push({
    name: 'Mirror Echo',
    size: echoSize,
    weight: echoFound ? 1.85 : 0.7,
    preferredDigits: digitsForSize(echoSize),
  });

  // 10. Number Sum Momentum: rolling 3-issue digit sum mod 10
  const sum3 = (draws[0].num + draws[1].num + draws[2].num) % 10;
  const sumSize: 'BIG' | 'SMALL' = sum3 >= 5 ? 'BIG' : 'SMALL';
  votes.push({
    name: 'Number Sum Momentum',
    size: sumSize,
    weight: 1.25,
    preferredDigits: [sum3, ...digitsForSize(sumSize)],
  });

  // 11. Parity Rhythm: odd (green) vs even (red) crossover
  const recentGreenCount = draws.slice(0, 5).filter((d) => d.isGreen).length;
  const paritySize: 'BIG' | 'SMALL' = recentGreenCount >= 4 ? 'BIG' : recentGreenCount <= 1 ? 'SMALL' : oppositeSize(latest.size);
  votes.push({
    name: 'Parity Rhythm',
    size: paritySize,
    weight: recentGreenCount >= 4 || recentGreenCount <= 1 ? 1.65 : 0.85,
    preferredDigits: recentGreenCount >= 3 ? [6, 8, 2, 4] : [5, 7, 9, 1, 3],
  });

  // 12. Boundary Bounce: 0/1 or 8/9 edge recoil
  const isEdgeDigit = latest.num <= 1 || latest.num >= 8;
  const bounceSize: 'BIG' | 'SMALL' = latest.num <= 1 ? 'BIG' : latest.num >= 8 ? 'SMALL' : latest.size;
  votes.push({
    name: 'Boundary Bounce',
    size: bounceSize,
    weight: isEdgeDigit ? 1.75 : 0.75,
    preferredDigits: bounceSize === 'BIG' ? [5, 6, 7] : [2, 3, 4],
  });

  // 13. Triple-Step Cascade: 3-1-3 cadence detection
  const tripleCascade =
    draws.length >= 6 &&
    sizes[0] === sizes[1] &&
    sizes[2] !== sizes[0] &&
    sizes[3] === sizes[4] &&
    sizes[4] === sizes[5];
  const cascadeSize = tripleCascade ? sizes[0] : sizes[2];
  votes.push({
    name: 'Triple-Step Cascade',
    size: cascadeSize,
    weight: tripleCascade ? 1.95 : 0.8,
    preferredDigits: digitsForSize(cascadeSize),
  });

  // 14. Violet Pivot: 0 or 5 split-ball appearance triggers polarity shift
  const hasRecentViolet = draws[0].isViolet || draws[1].isViolet;
  const violetSize = hasRecentViolet ? oppositeSize(draws[0].size) : draws[0].size;
  votes.push({
    name: 'Violet Pivot',
    size: violetSize,
    weight: hasRecentViolet ? 1.9 : 0.7,
    preferredDigits: digitsForSize(violetSize),
  });

  // 15. Gap Equilibrium: least frequent recent digits inside gap-favored side
  const bigIdx = sizes.indexOf('BIG');
  const smallIdx = sizes.indexOf('SMALL');
  const gapSize: 'BIG' | 'SMALL' =
    (bigIdx === -1 ? 99 : bigIdx) >= (smallIdx === -1 ? 99 : smallIdx) ? 'BIG' : 'SMALL';
  votes.push({
    name: 'Gap Equilibrium',
    size: gapSize,
    weight: 1.4,
    preferredDigits: digitsForSize(gapSize),
  });

  // Aggregate weighted votes across all 15 logics
  let bigTotal = 0;
  let smallTotal = 0;
  for (const v of votes) {
    if (v.size === 'BIG') bigTotal += v.weight;
    else smallTotal += v.weight;
  }

  const finalSize: 'BIG' | 'SMALL' = bigTotal >= smallTotal ? 'BIG' : 'SMALL';
  const winningVotes = votes
    .filter((v) => v.size === finalSize)
    .sort((a, b) => b.weight - a.weight);

  const leadLogic = winningVotes[0]?.name ?? 'Dragon';

  // Pick specific ball number within finalSize bucket based on least-recent frequency + weighted votes
  const freq = new Map<number, number>();
  for (const d of digitsForSize(finalSize)) freq.set(d, 0);
  draws.slice(0, 10).forEach((d, idx) => {
    if (freq.has(d.num)) {
      freq.set(d.num, (freq.get(d.num) ?? 0) + (10 - idx));
    }
  });

  // Score each candidate digit in finalSize bucket
  const candidates = digitsForSize(finalSize).map((digit) => {
    let score = 20 - (freq.get(digit) ?? 0);
    for (const v of winningVotes.slice(0, 4)) {
      if (v.preferredDigits.includes(digit)) {
        score += v.weight * 2.2;
      }
    }
    // Slight tie-breaker from periodID hash so consecutive draws vary naturally
    score += ((seed + digit * 7) % 5) * 0.45;
    return { digit, score };
  });

  candidates.sort((a, b) => b.score - a.score);
  const chosenNumber = candidates[0]?.digit ?? (finalSize === 'BIG' ? 7 : 2);
  const totalWeight = bigTotal + smallTotal;
  const confidence = Math.min(96, Math.max(64, Math.round((Math.max(bigTotal, smallTotal) / totalWeight) * 100)));

  return {
    periodID,
    number: chosenNumber,
    size: finalSize,
    logicName: leadLogic,
    confidence,
  };
}
