import { AppHeader } from '@client/components/AppHeader/AppHeader';
import { makeStyles, Skeleton, SkeletonItem, tokens } from '@fluentui/react-components';
import { useTranslation } from 'react-i18next';
import { useRoomJoinStyles } from './RoomJoin.styles';

const useStyles = makeStyles({
  title: {
    width: '42%',
  },
  line: {
    width: '84%',
  },
  shortLine: {
    width: '64%',
  },
  player: {
    width: '100%',
    height: '40px',
  },
  divider: {
    width: '100%',
    height: '1px',
    backgroundColor: tokens.colorNeutralStroke2,
  },
});

export function RoomConnectionLoading() {
  const { t } = useTranslation();
  const page = useRoomJoinStyles();
  const classes = useStyles();

  return (
    <div
      className={page.page}
      aria-busy="true"
    >
      <AppHeader />
      <main className={page.main}>
        <div className={page.content}>
          <div
            className={page.panel}
            role="status"
            aria-label={t('common.loading')}
          >
            <Skeleton>
              <SkeletonItem className={page.cover} />
              <div className={page.body}>
                <SkeletonItem
                  size={24}
                  className={classes.title}
                />
                <SkeletonItem
                  size={14}
                  className={classes.line}
                />
                <SkeletonItem
                  size={14}
                  className={classes.shortLine}
                />
                <div className={classes.divider} />
                <div className={page.players}>
                  <SkeletonItem className={classes.player} />
                  <SkeletonItem className={classes.player} />
                </div>
              </div>
            </Skeleton>
          </div>
        </div>
      </main>
    </div>
  );
}
