import React from 'react';
import {
  StyleSheet,
  ActivityIndicator,
  View,
} from 'react-native';
import { useThemeColor } from '../../constants/useThemeColor';
import { KeyboardAwareView, KeyboardAwareScrollView } from './KeyboardAwareView';

const LoadingState = ({ colors }) => (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={colors.primary} />
  </View>
);

export default function ScreenContainer({
  children,
  loading = false,
  scrollable = true,
  keyboardAvoiding = true,
  extraScrollHeight = 36,
  backgroundColor = null,
  scrollViewProps = null,
}) {
  const { colors } = useThemeColor();

  const containerStyles = [
    styles.container,
    { backgroundColor: backgroundColor || colors.background },
    loading && styles.loadingBackground,
  ];

  return (
    <View style={containerStyles}>
      {loading ? (
        <LoadingState colors={colors} />
      ) : scrollable ? (
        <KeyboardAwareScrollView
          enabled={keyboardAvoiding}
          contentContainerStyle={styles.scrollContent}
          extraScrollHeight={extraScrollHeight}
          {...(scrollViewProps || {})}
        >
          {children}
        </KeyboardAwareScrollView>
      ) : keyboardAvoiding ? (
        <KeyboardAwareView style={styles.nonScrollContent}>
          {children}
        </KeyboardAwareView>
      ) : (
        <View style={styles.nonScrollContent}>
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 110, // Floating tab bar (70px) + 15px offset + safe area buffer
  },
  nonScrollContent: {
    flex: 1,
  },
  loadingBackground: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
