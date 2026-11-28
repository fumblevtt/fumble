import { tokens } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';

const TREES = [
  { x: 52, y: 58, r: 18 },
  { x: 92, y: 40, r: 15 },
  { x: 128, y: 70, r: 17 },
  { x: 76, y: 96, r: 16 },
  { x: 36, y: 128, r: 14 },
  { x: 112, y: 120, r: 13 },
];

const PLAYERS = [
  { x: 168, y: 208, label: 'A' },
  { x: 134, y: 236, label: 'B' },
  { x: 182, y: 262, label: 'C' },
];

export function WelcomeIllustration({ className }: { className?: string }) {
  const { t } = useTranslation();
  const ink = tokens.colorNeutralForeground2;
  const faint = tokens.colorNeutralStroke1;
  const paper = tokens.colorNeutralBackground1;
  const brand = tokens.colorBrandBackground;
  const onBrand = tokens.colorNeutralForegroundOnBrand;
  const water = tokens.colorPaletteBlueBackground2;
  const waterInk = tokens.colorPaletteBlueBorderActive;
  const foliage = tokens.colorPaletteGreenBackground2;

  return (
    <svg
      className={className}
      viewBox="0 0 480 340"
      role="img"
      aria-label={t('welcome.illustration.label')}
    >
      <defs>
        <pattern
          id="welcome-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx="1"
            cy="1"
            r="1"
            fill={faint}
          />
        </pattern>
        <pattern
          id="welcome-fog"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="8"
            stroke={faint}
            strokeWidth="3"
          />
        </pattern>
      </defs>

      <rect
        width="480"
        height="340"
        fill="url(#welcome-grid)"
      />

      <path
        d="M228 0 C208 60 258 110 233 170 C208 230 248 290 223 340 L270 340 C295 290 255 230 280 170 C305 110 255 60 275 0 Z"
        fill={water}
        stroke="none"
      />
      <g
        fill="none"
        stroke={waterInk}
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M228 0 C208 60 258 110 233 170 C208 230 248 290 223 340" />
        <path d="M275 0 C255 60 305 110 280 170 C255 230 295 290 270 340" />
      </g>

      <path
        d="M10 300 C70 290 120 250 150 222 M196 184 C205 178 210 174 216 171 M300 170 C340 160 370 140 405 116"
        fill="none"
        stroke={ink}
        strokeWidth="2"
        strokeDasharray="2 7"
        strokeLinecap="round"
      />

      <g
        stroke={ink}
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <rect
          x="216"
          y="160"
          width="84"
          height="22"
          fill={paper}
          stroke="none"
        />
        <path
          d="M214 159 C240 157 270 160 302 158 M214 183 C240 185 270 182 302 184"
          fill="none"
        />
        {[226, 238, 250, 262, 274, 286].map((x) => (
          <line
            key={x}
            x1={x}
            y1="161"
            x2={x + 1}
            y2="182"
            strokeWidth="1.5"
          />
        ))}
      </g>

      <g
        stroke={ink}
        strokeWidth="2"
        strokeLinecap="round"
      >
        {TREES.map((tree) => (
          <g key={`${tree.x}-${tree.y}`}>
            <line
              x1={tree.x}
              y1={tree.y + tree.r - 4}
              x2={tree.x}
              y2={tree.y + tree.r + 6}
            />
            <circle
              cx={tree.x}
              cy={tree.y}
              r={tree.r}
              fill={foliage}
            />
          </g>
        ))}
      </g>

      <g
        fill={paper}
        stroke={ink}
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M388 112 L389 54 L397 54 L397 45 L405 45 L405 54 L413 54 L413 45 L421 45 L421 54 L429 54 L430 112 Z" />
        <path
          d="M403 112 L403 98 C403 92 415 92 415 98 L415 112"
          fill="none"
        />
        <line
          x1="409"
          y1="66"
          x2="409"
          y2="78"
        />
      </g>

      <g
        fill={paper}
        stroke={ink}
        strokeWidth="2"
        strokeLinejoin="round"
      >
        <path d="M342 214 L352 202 L366 206 L370 218 L356 224 Z" />
        <path d="M372 226 L380 218 L390 222 L388 232 L376 234 Z" />
      </g>

      <path
        d="M300 252 C350 242 420 256 480 246 L480 340 L292 340 C302 310 296 280 300 252 Z"
        fill="url(#welcome-fog)"
        stroke="none"
      />
      <text
        x="392"
        y="304"
        textAnchor="middle"
        fontSize="28"
        fontWeight="700"
        fill={faint}
      >
        ?
      </text>

      <path
        d="M182 200 C196 190 204 184 212 178"
        fill="none"
        stroke={brand}
        strokeWidth="2.5"
        strokeDasharray="5 5"
        strokeLinecap="round"
      />
      <path
        d="M202 176 L214 177 L209 188"
        fill="none"
        stroke={brand}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {PLAYERS.map((token) => (
        <g key={token.label}>
          <circle
            cx={token.x}
            cy={token.y}
            r="14"
            fill={brand}
          />
          <text
            x={token.x}
            y={token.y + 5}
            textAnchor="middle"
            fontSize="14"
            fontWeight="700"
            fill={onBrand}
          >
            {token.label}
          </text>
        </g>
      ))}

      <circle
        cx="330"
        cy="150"
        r="14"
        fill={paper}
        stroke={ink}
        strokeWidth="2.5"
      />
      <text
        x="330"
        y="155"
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill={ink}
      >
        ?
      </text>

      <g
        fill={ink}
        fontStyle="italic"
        fontSize="14"
      >
        <text
          x="409"
          y="132"
          textAnchor="middle"
        >
          {t('welcome.illustration.watchtower')}
        </text>
        <text
          x="258"
          y="206"
          textAnchor="middle"
        >
          {t('welcome.illustration.oldBridge')}
        </text>
        <text
          x="84"
          y="160"
          textAnchor="middle"
        >
          {t('welcome.illustration.darkwood')}
        </text>
      </g>
    </svg>
  );
}
