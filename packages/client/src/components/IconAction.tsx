import { Button, Tooltip } from '@fluentui/react-components';
import type { ReactElement } from 'react';

export function IconAction({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: ReactElement;
  onClick: () => void;
}) {
  return (
    <Tooltip
      content={label}
      relationship="label"
    >
      <Button
        appearance="subtle"
        size="small"
        icon={icon}
        onClick={onClick}
      />
    </Tooltip>
  );
}
