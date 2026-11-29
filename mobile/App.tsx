import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppNavigator } from './src/navigation/AppNavigator';
import { ThemeProvider } from './src/theme/ThemeContext';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error || 'Erro inesperado no aplicativo');
    return { hasError: true, errorMessage: message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.fallbackContainer}>
          <ScrollView contentContainerStyle={styles.fallbackCard}>
            <Text style={styles.fallbackTitle}>Ops! Ocorreu um imprevisto</Text>
            <Text style={styles.fallbackBody}>
              O BeyondTime encontrou um erro inesperado nesta tela. Toque abaixo para tentar abrir
              novamente.
            </Text>
            <Text style={styles.fallbackCode} selectable>
              {this.state.errorMessage}
            </Text>
            <TouchableOpacity
              onPress={() => this.setState({ hasError: false, errorMessage: '' })}
              style={styles.fallbackBtn}
              accessibilityRole="button"
            >
              <Text style={styles.fallbackBtnText}>Tentar novamente</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <RootErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider>
          <AppNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  fallbackContainer: {
    flex: 1,
    backgroundColor: '#FFFBF8',
    justifyContent: 'center',
    padding: 24,
  },
  fallbackCard: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 16,
  },
  fallbackTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#5A081D',
  },
  fallbackBody: {
    fontSize: 16,
    lineHeight: 24,
    color: '#3F2A30',
  },
  fallbackCode: {
    fontSize: 13,
    color: '#7A1C2B',
    backgroundColor: '#FDECEF',
    padding: 12,
    borderRadius: 10,
  },
  fallbackBtn: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#B80D29',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  fallbackBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
