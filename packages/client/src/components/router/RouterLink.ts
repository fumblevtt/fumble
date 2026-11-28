import { type BreadcrumbButtonProps, Link, type LinkProps } from '@fluentui/react-components';
import { withRouterLink } from './withRouterLink';
import { BreadcrumbButton } from '@fluentui/react-components';

export const RouterLink = withRouterLink<LinkProps>(Link);
export const RouterBreadcrumbButton = withRouterLink<BreadcrumbButtonProps>(BreadcrumbButton);
