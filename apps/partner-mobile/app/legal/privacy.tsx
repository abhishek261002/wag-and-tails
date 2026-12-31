import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from '@wag/ui-mobile';
import { colors, spacing } from '@wag/design-tokens';
import { goBack } from '../../src/lib/nav';
import { BackArrow } from '@wag/ui-mobile';

export default function PartnerPrivacyScreen() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => goBack()} accessibilityLabel="Go back"><BackArrow /></TouchableOpacity>
        <Text style={styles.title}>Privacy Policy</Text>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.updated}>Last updated: 31 December 2026</Text>
        <Text style={styles.heading}>1. Data We Collect</Text>
        <Text style={styles.body}>Your name, phone number, email, age, address and city. Your Aadhaar number and photos of the card. Your bank account or UPI ID, to pay your earnings. Photos and videos of your grooming tools. Your working hours, jobs, earnings and payouts, and messages you send to customers or our team.</Text>
        <Text style={styles.heading}>2. How We Use Your Data</Text>
        <Text style={styles.body}>We use it to check who you are, offer you jobs in your city, let customers know who is coming, pay you, and help you when something goes wrong. We do not sell your data.</Text>
        <Text style={styles.heading}>3. Aadhaar Details</Text>
        <Text style={styles.body}>Your Aadhaar number and card photos are kept encrypted and are used only to verify who you are. Only our verification team can see them, and they are deleted if your application is rejected.</Text>
        <Text style={styles.heading}>4. Location</Text>
        <Text style={styles.body}>The app uses your location while it is open, to show jobs near you. Once you set off for a job, it also shares your location in the background, even when the app is closed or the screen is off, so the customer can follow your arrival and see the walk. Your phone shows a notification the whole time. Sharing stops when the job ends.</Text>
        <Text style={styles.heading}>5. What Customers See</Text>
        <Text style={styles.body}>The customer of a job sees your name, photo, rating, phone number and, during the job, your location. They do not see your Aadhaar details or home address.</Text>
        <Text style={styles.heading}>6. How Long We Keep It</Text>
        <Text style={styles.body}>We keep your data while your account is active. To delete your account, open Account, Delete my account. Our team settles open jobs and payments with you, then deletes your account and Aadhaar details. Records of past jobs and payments are kept for as long as tax law requires.</Text>
        <Text style={styles.heading}>7. Security</Text>
        <Text style={styles.body}>All data is sent over HTTPS and stored securely.</Text>
        <Text style={styles.heading}>8. Contact</Text>
        <Text style={styles.body}>Privacy questions: info@wagandtails.in</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing[5], paddingTop: spacing[5], paddingBottom: spacing[3] },
  back: { fontFamily: 'Inter', fontSize: 15, color: colors.brandBrown, fontWeight: '600' },
  title: { fontFamily: 'Inter', fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  content: { paddingHorizontal: spacing[5], paddingBottom: spacing[12] },
  updated: { fontFamily: 'Inter', fontSize: 12, color: colors.textMuted, marginBottom: spacing[4] },
  heading: { fontFamily: 'Inter', fontSize: 15, fontWeight: '800', color: colors.textPrimary, marginTop: spacing[4], marginBottom: spacing[2] },
  body: { fontFamily: 'Inter', fontSize: 14, color: colors.textSecondary, lineHeight: 22 },
});
