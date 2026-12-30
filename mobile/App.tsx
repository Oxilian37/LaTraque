import { useEffect, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { boot, saveProfile, useApp } from './src/lib/store';
import { C, Toasts } from './src/ui/kit';
import { HistoryScreen, HomeScreen, NameScreen, PermissionsScreen, RulesScreen, TutorialScreen, type Nav } from './src/screens/Welcome';
import { LobbyScreen, SelectionScreen } from './src/screens/Lobby';
import { GameScreen } from './src/screens/Game';
import { EndScreen, ReplayScreen } from './src/screens/End';

function Root() {
  const { loaded, profile, view } = useApp();
  const [nav, setNav] = useState<Nav>('home');
  const [replay, setReplay] = useState<string | null>(null);
  useEffect(() => { boot(); }, []);
  useEffect(() => { if (view && view.phase !== 'ended') { setReplay(null); setNav('home'); } }, [view?.phase]);
  useEffect(() => { if (!profile.name) { setNav('home'); setReplay(null); } }, [profile.name]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (replay) { setReplay(null); return true; }
      if (nav !== 'home') { setNav('home'); return true; }
      return !!view;
    });
    return () => sub.remove();
  }, [nav, replay, !!view]);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const home = () => setNav('home');
  let screen;
  if (!profile.name) screen = <NameScreen />;
  else if (replay) screen = <ReplayScreen id={replay} onBack={() => setReplay(null)} />;
  else if (view?.phase === 'lobby') screen = <LobbyScreen />;
  else if (view?.phase === 'selection') screen = <SelectionScreen />;
  else if (view?.phase === 'playing') screen = <GameScreen />;
  else if (view?.phase === 'ended') screen = <EndScreen openReplay={setReplay} />;
  else if (!profile.onboarded || nav === 'permissions') screen = <PermissionsScreen onDone={home} />;
  else if (!profile.tutorialSeen || nav === 'tutorial') screen = <TutorialScreen onDone={() => { saveProfile({ tutorialSeen: true }); home(); }} />;
  else if (nav === 'rules') screen = <RulesScreen onBack={home} />;
  else if (nav === 'history') screen = <HistoryScreen onBack={home} open={setReplay} />;
  else screen = <HomeScreen go={setNav} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, overflow: 'hidden' }}>
      {screen}
      <Toasts top={view?.phase === 'playing' ? 190 : 8} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <Root />
    </SafeAreaProvider>
  );
}
