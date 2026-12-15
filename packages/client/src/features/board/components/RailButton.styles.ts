import {
  createCustomFocusIndicatorStyle,
  type GriffelStyle,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { mountIn } from '@client/lib/motion';

// The space on either side of the buttons is also the gap to the content card beside a closed drawer.
export const RAIL_WIDTH = 48;
export const RAIL_GAP = (RAIL_WIDTH - 40) / 2;

const insetRing: GriffelStyle = {
  ...shorthands.borderColor(tokens.colorTransparentStroke),
  ...shorthands.borderRadius(tokens.borderRadiusMedium),
  boxShadow: 'none',
  // Inside the button, so the rail's edge cannot clip it.
  outlineWidth: tokens.strokeWidthThick,
  outlineStyle: 'solid',
  outlineColor: tokens.colorStrokeFocus2,
  outlineOffset: `calc(-1 * ${tokens.strokeWidthThick})`,
};

export const useRailButtonStyles = makeStyles({
  // Fluent's subtle hover is nearly the rail's own color and tints the icon like a selection.
  button: {
    borderRadius: tokens.borderRadiusMedium,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground2Hover,
      color: tokens.colorNeutralForeground1,
      '& .fui-Button__icon': { color: tokens.colorNeutralForeground1 },
    },
    ':hover:active': {
      backgroundColor: tokens.colorNeutralBackground2Pressed,
      color: tokens.colorNeutralForeground1,
      '& .fui-Button__icon': { color: tokens.colorNeutralForeground1 },
    },
    ...createCustomFocusIndicatorStyle(insetRing),
    // Overrides Fluent's Firefox-only focus ring.
    '@supports (-moz-appearance:button)': createCustomFocusIndicatorStyle(insetRing),
  },
  // On the rail's edge, not the button's.
  active: {
    position: 'relative',
    overflow: 'visible',
    '&:before': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: `${-RAIL_GAP}px`,
      borderLeft: `2px solid ${tokens.colorBrandForeground1}`,
      ...mountIn({ from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } }),
    },
  },
});
