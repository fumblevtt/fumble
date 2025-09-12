import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import { ChatStoreProvider, createChatStore } from './store/useChat';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <FluentProvider theme={webLightTheme}>
    <ChatStoreProvider store={createChatStore()}>
      <App />
    </ChatStoreProvider>
  </FluentProvider>,
);

