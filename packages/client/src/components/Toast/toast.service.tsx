import React from 'react';
import { Link, Toast, ToastBody, ToastTitle, ToastTrigger } from '@fluentui/react-components';
import type { useToastController } from '@fluentui/react-components';
import i18n from '@client/lib/i18n';
import type { ToastProps } from './ToastProvider';

type ToastController = ReturnType<typeof useToastController>;

export type ToasterName = 'app' | 'board';

const controllers = new Map<ToasterName, ToastController>();

export const registerToastController = (
  controller: ToastController | null,
  name: ToasterName = 'app',
) => {
  if (controller) controllers.set(name, controller);
  else controllers.delete(name);
};

function getController(name: ToasterName = 'app') {
  const controller = controllers.get(name) ?? controllers.get('app');
  if (!controller) {
    console.warn('Toast controller not registered yet');
    return null;
  }
  return controller;
}

export const showToast = (props: ToastProps) => {
  const controller = getController(props.toaster);
  if (!controller) return;

  const toast: Required<
    Omit<ToastProps, 'text' | 'body' | 'subtitle' | 'media' | 'titleAction' | 'id' | 'toaster'>
  > = {
    title: props.title,
    intent: props.intent ?? 'info',
    timeout: props.timeout ?? 3000,
    position: props.position ?? 'bottom-end',
    dismissible: props.dismissible ?? false,
  };

  controller.dispatchToast(
    <Toast>
      <ToastTitle
        media={props.media}
        action={
          toast.dismissible ? (
            <ToastTrigger>
              <Link>{i18n.t('toast.dismiss')}</Link>
            </ToastTrigger>
          ) : (
            props.titleAction
          )
        }
      >
        {toast.title}
      </ToastTitle>
      {(props.body ?? props.text) ? (
        <ToastBody subtitle={props.subtitle}>{props.body ?? props.text}</ToastBody>
      ) : null}
    </Toast>,
    {
      ...(props.id && { toastId: props.id }),
      intent: toast.intent,
      timeout: toast.timeout,
      position: toast.position,
    },
  );
};

export const dismissToast: ToastController['dismissToast'] = (...args) => {
  getController()?.dismissToast(...args);
};

export const dismissAllToasts: ToastController['dismissAllToasts'] = (...args) => {
  getController()?.dismissAllToasts(...args);
};

export const updateToast: ToastController['updateToast'] = (...args) => {
  getController()?.updateToast(...args);
};

export const pauseToast: ToastController['pauseToast'] = (...args) => {
  getController()?.pauseToast(...args);
};

export const playToast: ToastController['playToast'] = (...args) => {
  getController()?.playToast(...args);
};
