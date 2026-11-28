import * as React from 'react';
import { createLink, type LinkComponent, type LinkProps } from '@tanstack/react-router';

export function withRouterLink<TProps extends LinkProps>(
  Component: React.ForwardRefExoticComponent<TProps & React.RefAttributes<HTMLAnchorElement>>,
) {
  const WrappedComponent = React.forwardRef<HTMLAnchorElement, TProps>((props, ref) => (
    // @ts-expect-error
    <Component
      {...props}
      ref={ref}
    />
  ));

  const CreatedLinkComponent = createLink(WrappedComponent);

  const CustomLink: LinkComponent<typeof WrappedComponent> = (props) => (
    <CreatedLinkComponent
      preload="intent"
      {...props}
    />
  );

  return CustomLink;
}
