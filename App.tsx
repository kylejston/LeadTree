import React from 'react';
import {
  SafeAreaView,
  Text,
  StyleSheet,
  FlatList,
  View,
  ActivityIndicator,
  InteractionManager,
  TouchableOpacity,
  TouchableWithoutFeedback,
  TextInput,
  Button,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Modal,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  createLead,
  getActiveLeads,
  getLeadsForReindex,
  updateLeadById,
  updateLeadByIdReturningAll,
} from './shared/leadsService';

const appStartMs =
  (globalThis as { __leadTreeAppStartMs?: number }).__leadTreeAppStartMs ?? Date.now();

type Lead = {
  id: string;
  name: string;
  phone: string;
  notes: string | null;
  status: 'New' | 'Needs Callback' | 'Contacted' | 'Closed';
  follow_up_status: 'New' | 'Contacted' | 'Waiting Reply' | 'Closed' | null;
  queue_position: number | null;
  created_at: string | null;
};

const STATUS_OPTIONS: Lead['status'][] = ['New', 'Needs Callback', 'Contacted', 'Closed'];
const FOLLOW_UP_OPTIONS: NonNullable<Lead['follow_up_status']>[] = [
  'New',
  'Contacted',
  'Waiting Reply',
  'Closed',
];
const EMPTY_QUEUE_MESSAGE = "🎉 You're all caught up! Add your next lead.";
export default function App() {
  const [leads, setLeads] = React.useState<Lead[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMessage, setErrorMessage] = React.useState('');
  const [currentScreen, setCurrentScreen] = React.useState<'queue' | 'detail' | 'add'>('queue');
  const [selectedLead, setSelectedLead] = React.useState<Lead | null>(null);
  const [notesInput, setNotesInput] = React.useState('');
  const [statusInput, setStatusInput] = React.useState<Lead['status']>('New');
  const [followUpInput, setFollowUpInput] =
    React.useState<NonNullable<Lead['follow_up_status']>>('New');
  const [quickTextTemplate, setQuickTextTemplate] = React.useState<'initial' | 'second'>('initial');
  const [quickTextMessage, setQuickTextMessage] = React.useState('');
  const [newLeadName, setNewLeadName] = React.useState('');
  const [newLeadPhone, setNewLeadPhone] = React.useState('');
  const [newLeadNotes, setNewLeadNotes] = React.useState('');
  const [captureModalVisible, setCaptureModalVisible] = React.useState(false);
  const [captureName, setCaptureName] = React.useState('');
  const [capturePhone, setCapturePhone] = React.useState('');
  const [captureNotes, setCaptureNotes] = React.useState('');
  const [captureError, setCaptureError] = React.useState('');
  const [isCapturingLead, setIsCapturingLead] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [detailMessage, setDetailMessage] = React.useState('');
  const [addLeadMessage, setAddLeadMessage] = React.useState('');
  const hasLoggedFirstRender = React.useRef(false);

  const getFriendlyQueueError = React.useCallback(() => {
    return 'We could not load your queue right now. Please try again.';
  }, []);

  const sortLeadsByQueue = React.useCallback((leadList: Lead[]) => {
    return [...leadList].sort((a, b) => {
      const aPos = a.queue_position ?? Number.MAX_SAFE_INTEGER;
      const bPos = b.queue_position ?? Number.MAX_SAFE_INTEGER;
      if (aPos !== bPos) {
        return aPos - bPos;
      }
      return new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime();
    });
  }, []);

  const normalizeLeadRows = React.useCallback((rows: Array<Partial<Lead>>) => {
    return rows.map((lead) => ({
      ...lead,
      status: STATUS_OPTIONS.includes(lead.status as Lead['status'])
        ? (lead.status as Lead['status'])
        : 'New',
      follow_up_status: FOLLOW_UP_OPTIONS.includes(
        lead.follow_up_status as NonNullable<Lead['follow_up_status']>
      )
        ? (lead.follow_up_status as NonNullable<Lead['follow_up_status']>)
        : 'New',
      queue_position:
        typeof lead.queue_position === 'number' && Number.isFinite(lead.queue_position)
          ? lead.queue_position
          : null,
    })) as Lead[];
  }, []);

  const reindexQueuePositions = React.useCallback(async () => {
    const { data, error } = await getLeadsForReindex();

    if (error) {
      throw new Error(error.message);
    }

    const activeLeads = ((data ?? []) as Array<Pick<Lead, 'id' | 'queue_position' | 'created_at'>>).sort(
      (a, b) => {
        const aPos =
          typeof a.queue_position === 'number' && Number.isFinite(a.queue_position)
            ? a.queue_position
            : Number.MAX_SAFE_INTEGER;
        const bPos =
          typeof b.queue_position === 'number' && Number.isFinite(b.queue_position)
            ? b.queue_position
            : Number.MAX_SAFE_INTEGER;
        if (aPos !== bPos) {
          return aPos - bPos;
        }
        return new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime();
      }
    );
    for (let index = 0; index < activeLeads.length; index += 1) {
      const expectedPosition = index + 1;
      const lead = activeLeads[index];
      if (lead.queue_position !== expectedPosition) {
        const { error: updateError } = await updateLeadById(lead.id, {
          queue_position: expectedPosition,
        });
        if (updateError) {
          throw new Error(updateError.message);
        }
      }
    }
  }, []);

  const loadLeads = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const { data, error } = await getActiveLeads();
      if (error) {
        setErrorMessage(getFriendlyQueueError());
      } else {
        const normalized = normalizeLeadRows((data ?? []) as Array<Partial<Lead>>);
        const sortedLeads = sortLeadsByQueue(normalized);
        const activeLeadsForQueue = sortedLeads.filter((lead) => lead.status !== 'Closed');
        const queueNeedsReindex = activeLeadsForQueue.some(
          (lead, index) => lead.queue_position !== index + 1
        );
        if (queueNeedsReindex) {
          await reindexQueuePositions();
          const { data: reloadedData, error: reloadError } = await getActiveLeads();
          if (reloadError) {
            setErrorMessage(getFriendlyQueueError());
            return;
          }
          setLeads(sortLeadsByQueue(normalizeLeadRows((reloadedData ?? []) as Array<Partial<Lead>>)));
          return;
        }
        setLeads(sortedLeads);
      }
    } catch (error) {
      setErrorMessage(getFriendlyQueueError());
    } finally {
      setIsLoading(false);
    }
  }, [getFriendlyQueueError, normalizeLeadRows, reindexQueuePositions, sortLeadsByQueue]);

  const completeLead = async (leadToComplete?: Lead) => {
    const targetLead = leadToComplete ?? selectedLead;
    if (!targetLead) {
      return;
    }

    const leadId = targetLead.id;
    if (!leadId) {
      setDetailMessage('Invalid lead id');
      return;
    }

    setIsSaving(true);
    setDetailMessage('');
    try {
      const updatePayload = { status: 'Closed' as const };
      const { data, error } = await updateLeadByIdReturningAll(leadId, updatePayload);
      const affectedRows = data?.length ?? 0;

      if (error) {
        setDetailMessage(error.message);
        return;
      }
      if (affectedRows === 0) {
        setDetailMessage('No matching lead was updated.');
        return;
      }

      setLeads((previousLeads) => {
        const nextLeads = previousLeads.map((lead) => {
          if (lead.id === targetLead.id) {
            return { ...lead, status: 'Closed' as const };
          }
          if (
            lead.status !== 'Closed' &&
            lead.queue_position != null &&
            targetLead.queue_position != null &&
            lead.queue_position > targetLead.queue_position
          ) {
            return { ...lead, queue_position: lead.queue_position - 1 };
          }
          return lead;
        });
        return sortLeadsByQueue(nextLeads);
      });

      await reindexQueuePositions();
      if (selectedLead?.id === targetLead.id) {
        setCurrentScreen('queue');
        setSelectedLead(null);
      }
      setDetailMessage('');
      await loadLeads();
    } catch (error) {
      setDetailMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  };

  if (!hasLoggedFirstRender.current) {
    hasLoggedFirstRender.current = true;
    console.log('[startup] first React render reached');
  }

  React.useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => {});
    return () => {
      task.cancel();
    };
  }, []);

  React.useEffect(() => {
    if (currentScreen === 'queue') {
      loadLeads();
    }
  }, [currentScreen, loadLeads]);

  const formatCreatedAt = (value: string | null) => {
    if (!value) {
      return 'Unknown time';
    }
    return new Date(value).toLocaleString();
  };

  const resetCaptureModal = React.useCallback(() => {
    setCaptureName('');
    setCapturePhone('');
    setCaptureNotes('');
    setCaptureError('');
  }, []);

  const openCaptureModal = React.useCallback(() => {
    setCaptureError('');
    setCaptureModalVisible(true);
  }, []);

  const closeCaptureModal = React.useCallback(() => {
    setCaptureModalVisible(false);
    resetCaptureModal();
    Keyboard.dismiss();
  }, [resetCaptureModal]);

  const saveQuickLead = async () => {
    const phone = capturePhone.trim();
    const name = captureName.trim() || 'Unknown';
    const notes = captureNotes.trim();

    if (!phone) {
      setCaptureError('Phone is required');
      return;
    }

    setCaptureError('');
    setIsCapturingLead(true);
    try {
      const payload = {
        name,
        phone,
        ...(notes ? { notes } : {}),
      };
      const { error } = await createLead(payload);

      if (error) {
        setCaptureError(error.message);
        return;
      }

      const optimisticLead: Lead = {
        id: `local-${Date.now()}`,
        name,
        phone,
        notes: notes || '',
        status: 'New',
        follow_up_status: 'New',
        queue_position: queueLeads.length + 1,
        created_at: new Date().toISOString(),
      };
      setLeads((previousLeads) => sortLeadsByQueue([...previousLeads, optimisticLead]));
      closeCaptureModal();
      await loadLeads();
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsCapturingLead(false);
    }
  };

  const openLeadDetail = React.useCallback((lead: Lead) => {
    setSelectedLead(lead);
    setNotesInput(lead.notes ?? '');
    setStatusInput(lead.status ?? 'New');
    setFollowUpInput(lead.follow_up_status ?? 'New');
    setQuickTextTemplate('initial');
    setQuickTextMessage('');
    setDetailMessage('');
    setCurrentScreen('detail');
  }, []);

  const updateFollowUpStatus = async (nextStatus: NonNullable<Lead['follow_up_status']>) => {
    if (!selectedLead) {
      return;
    }

    const previousStatus = followUpInput;
    setFollowUpInput(nextStatus);
    setDetailMessage('');
    try {
      const { error } = await updateLeadById(selectedLead.id, {
        follow_up_status: nextStatus,
      });
      if (error) {
        setFollowUpInput(previousStatus);
        setDetailMessage(error.message);
        return;
      }

      const updatedLead: Lead = { ...selectedLead, follow_up_status: nextStatus };
      setSelectedLead(updatedLead);
      setLeads((previousLeads) =>
        previousLeads.map((lead) => (lead.id === updatedLead.id ? updatedLead : lead))
      );
      setDetailMessage('Follow-up status updated');
    } catch (error) {
      setFollowUpInput(previousStatus);
      setDetailMessage(error instanceof Error ? error.message : 'Failed to update follow-up status');
    }
  };

  const copyQuickText = async () => {
    if (!selectedLead) {
      return;
    }
    const trimmedName = selectedLead.name?.trim() ?? '';
    const initialMessage =
      !trimmedName || trimmedName.toLowerCase() === 'unknown'
        ? 'Hey there, I just tried reaching you — what’s the best way to help you today?'
        : `Hey, this is ${trimmedName}. I just tried reaching you — what’s the best way to help you today?`;
    const secondMessage = 'Just following up with you — still need help with insurance quotes?';
    const messageToCopy = quickTextTemplate === 'second' ? secondMessage : initialMessage;

    try {
      await Clipboard.setStringAsync(messageToCopy);
      setQuickTextMessage('Copied to clipboard');
    } catch (error) {
      setQuickTextMessage(error instanceof Error ? error.message : 'Could not copy message');
    }
  };

  const saveLeadNotes = async () => {
    Keyboard.dismiss();
    if (!selectedLead) {
      return;
    }

    const leadId = selectedLead.id;
    if (!leadId) {
      setDetailMessage('Invalid lead id');
      return;
    }

    setIsSaving(true);
    setDetailMessage('');
    try {
      const notesValue = notesInput.trim();
      const updatePayload = {
        notes: notesValue ? notesValue : null,
        status: statusInput,
        follow_up_status: followUpInput,
      };
      const { error } = await updateLeadById(leadId, updatePayload);

      if (error) {
        setDetailMessage(error.message);
      } else {
        const updatedLead: Lead = {
          ...selectedLead,
          notes: updatePayload.notes,
          status: updatePayload.status,
          follow_up_status: updatePayload.follow_up_status,
        };
        setSelectedLead(updatedLead);
        setLeads((previousLeads) =>
          previousLeads.map((lead) => (lead.id === updatedLead.id ? updatedLead : lead))
        );
        setDetailMessage('Changes saved successfully');
        await loadLeads();
      }
    } catch (error) {
      setDetailMessage(error instanceof Error ? error.message : 'Could not save your changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const saveNewLead = async () => {
    const name = newLeadName.trim();
    const phone = newLeadPhone.trim();

    if (!name || !phone) {
      setAddLeadMessage('Name and Phone are required');
      return;
    }

    setIsSaving(true);
    setAddLeadMessage('');

    try {
      const payload = {
        name,
        phone,
      };

      const { error } = await createLead(payload);

      if (error) {
        setAddLeadMessage(error.message);
      } else {
        await reindexQueuePositions();
        await loadLeads();
        setNewLeadName('');
        setNewLeadPhone('');
        setNewLeadNotes('');
        setCurrentScreen('queue');
      }
    } catch (error) {
      setAddLeadMessage(error instanceof Error ? error.message : 'Could not add this lead right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const queueLeads = React.useMemo(
    () =>
      leads.filter(
        (lead) =>
          lead.status !== 'Closed' &&
          typeof lead.queue_position === 'number' &&
          Number.isFinite(lead.queue_position)
      ),
    [leads]
  );
  const activeLead = queueLeads[0] ?? null;
  const remainingQueueLeads = queueLeads.slice(1);
  const activeNotesPreview = React.useMemo(() => {
    if (!activeLead?.notes) {
      return 'No notes yet.';
    }
    const trimmed = activeLead.notes.trim();
    if (!trimmed) {
      return 'No notes yet.';
    }
    return trimmed.length > 90 ? `${trimmed.slice(0, 90)}...` : trimmed;
  }, [activeLead]);

  const renderLead = React.useCallback(
    ({ item }: { item: Lead }) => (
      <TouchableOpacity style={styles.card} onPress={() => openLeadDetail(item)}>
        <Text style={styles.queueLabel}>Queue #{item.queue_position ?? '-'}</Text>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.meta}>{item.phone}</Text>
        <Text style={styles.statusBadge}>{item.status}</Text>
      </TouchableOpacity>
    ),
    [openLeadDetail]
  );
  const keyExtractor = React.useCallback((item: Lead) => item.id, []);

  return (
    <SafeAreaView style={styles.container}>
      {currentScreen === 'queue' ? (
        <>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Today Queue</Text>
            <TouchableOpacity
              onPress={openCaptureModal}
            >
              <Text style={styles.addLeadLink}>+ Add Lead</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.sectionTitle}>NOW WORKING</Text>
          <View style={styles.nowWorkingCard}>
            {activeLead ? (
              <>
                <Text style={styles.nowWorkingName}>{activeLead.name}</Text>
                <Text style={styles.nowWorkingPhone}>{activeLead.phone}</Text>
                <Text style={styles.nowWorkingStatus}>Status: {activeLead.status}</Text>
                <Text style={styles.nowWorkingNotes}>Notes: {activeNotesPreview}</Text>
                <Text style={styles.queueHintText}>
                  Queue #{activeLead.queue_position ?? '-'} - tap complete to move to next.
                </Text>
                <View style={styles.nowWorkingButtonRow}>
                  <Button
                    title={isSaving ? 'Completing...' : 'Complete'}
                    onPress={() => void completeLead(activeLead)}
                    disabled={isSaving}
                  />
                </View>
              </>
            ) : (
              <Text style={styles.caughtUpText}>{EMPTY_QUEUE_MESSAGE}</Text>
            )}
          </View>
          {isLoading && leads.length > 0 ? (
            <View style={styles.inlineLoadingRow}>
              <ActivityIndicator size="small" />
              <Text style={styles.inlineLoadingText}>Refreshing queue...</Text>
            </View>
          ) : null}
          {errorMessage && queueLeads.length > 0 ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
              <Button title="Retry" onPress={() => void loadLeads()} />
            </View>
          ) : null}
          {isLoading && leads.length === 0 ? (
            <View style={styles.centerBlock}>
              <ActivityIndicator size="small" />
              <Text style={styles.status}>Loading leads...</Text>
            </View>
          ) : errorMessage && queueLeads.length === 0 ? (
            <View style={styles.centerBlock}>
              <Text style={styles.status}>{errorMessage}</Text>
              <View style={styles.retryButtonRow}>
                <Button title="Retry" onPress={() => void loadLeads()} />
              </View>
            </View>
          ) : !activeLead ? (
            <View style={styles.centerBlock}>
              <Text style={styles.caughtUpText}>{EMPTY_QUEUE_MESSAGE}</Text>
            </View>
          ) : remainingQueueLeads.length === 0 ? (
            <View style={styles.centerBlock}>
              <Text style={styles.status}>No one waiting in queue.</Text>
            </View>
          ) : (
            <>
              <Text style={styles.sectionTitle}>UP NEXT</Text>
              <FlatList
                data={remainingQueueLeads}
                keyExtractor={keyExtractor}
                renderItem={renderLead}
                contentContainerStyle={styles.listContent}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={7}
                removeClippedSubviews
              />
            </>
          )}
          <TouchableOpacity style={styles.floatingAddButton} onPress={openCaptureModal}>
            <Text style={styles.floatingAddButtonText}>+ Add Lead</Text>
          </TouchableOpacity>
        </>
      ) : currentScreen === 'detail' ? (
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <KeyboardAvoidingView
            style={styles.detailKeyboardContainer}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          >
            <View style={styles.detailContainer}>
              <TouchableOpacity
                onPress={() => {
                  setCurrentScreen('queue');
                  setDetailMessage('');
                }}
              >
                <Text style={styles.backLink}>Back to Queue</Text>
              </TouchableOpacity>
              <Text style={styles.title}>Lead Detail</Text>
              <Text style={styles.fieldLabel}>Name</Text>
              <Text style={styles.fieldValue}>{selectedLead?.name ?? ''}</Text>
              <Text style={styles.fieldLabel}>Phone</Text>
              <Text style={styles.fieldValue}>{selectedLead?.phone ?? ''}</Text>
              <Text style={styles.fieldLabel}>Created</Text>
              <Text style={styles.fieldValue}>{formatCreatedAt(selectedLead?.created_at ?? null)}</Text>
              <Text style={styles.fieldLabel}>Queue Position</Text>
              <Text style={styles.fieldValue}>
                {selectedLead?.queue_position != null ? selectedLead.queue_position : '-'}
              </Text>
              <Text style={styles.fieldLabel}>Status</Text>
              <View style={styles.statusPickerRow}>
                {STATUS_OPTIONS.map((status) => (
                  <TouchableOpacity
                    key={status}
                    style={[styles.statusOption, statusInput === status && styles.statusOptionActive]}
                    onPress={() => setStatusInput(status)}
                  >
                    <Text style={styles.statusOptionText}>{status}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Follow-Up Status</Text>
              <View style={styles.statusPickerRow}>
                {FOLLOW_UP_OPTIONS.map((status) => (
                  <TouchableOpacity
                    key={status}
                    style={[styles.statusOption, followUpInput === status && styles.statusOptionActive]}
                    onPress={() => void updateFollowUpStatus(status)}
                  >
                    <Text style={styles.statusOptionText}>{status}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Quick Text</Text>
              <View style={styles.quickTextTemplateRow}>
                <TouchableOpacity
                  style={[
                    styles.quickTextTemplateButton,
                    quickTextTemplate === 'initial' && styles.quickTextTemplateButtonActive,
                  ]}
                  onPress={() => setQuickTextTemplate('initial')}
                >
                  <Text style={styles.quickTextTemplateText}>Initial Follow-Up</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.quickTextTemplateButton,
                    quickTextTemplate === 'second' && styles.quickTextTemplateButtonActive,
                  ]}
                  onPress={() => setQuickTextTemplate('second')}
                >
                  <Text style={styles.quickTextTemplateText}>Second Follow-Up</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.quickTextButtonRow}>
                <Button title="Quick Text" onPress={() => void copyQuickText()} />
              </View>
              {quickTextMessage ? <Text style={styles.quickTextMessage}>{quickTextMessage}</Text> : null}
              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={styles.notesInput}
                multiline
                blurOnSubmit
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                value={notesInput}
                onChangeText={setNotesInput}
                editable={!isSaving}
                placeholder="Add notes"
              />
              <View style={styles.saveButtonRow}>
                <Button
                  title={isSaving ? 'Completing...' : 'Complete Lead'}
                  onPress={() => void completeLead()}
                  disabled={isSaving}
                />
              </View>
              <View style={styles.saveButtonRow}>
                <Button
                  title={isSaving ? 'Saving...' : 'Save Changes'}
                  onPress={saveLeadNotes}
                  disabled={isSaving}
                />
              </View>
              {detailMessage ? <Text style={styles.status}>{detailMessage}</Text> : null}
            </View>
          </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      ) : (
        <View style={styles.detailContainer}>
          <TouchableOpacity
            onPress={() => {
              setCurrentScreen('queue');
              setAddLeadMessage('');
            }}
          >
            <Text style={styles.backLink}>Back to Queue</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Add Lead</Text>
          <TextInput
            style={styles.notesInput}
            value={newLeadName}
            onChangeText={setNewLeadName}
            editable={!isSaving}
            placeholder="Name"
            multiline={false}
          />
          <TextInput
            style={styles.notesInput}
            value={newLeadPhone}
            onChangeText={setNewLeadPhone}
            editable={!isSaving}
            placeholder="Phone"
            keyboardType="phone-pad"
            multiline={false}
          />
          <TextInput
            style={styles.notesInput}
            value={newLeadNotes}
            onChangeText={setNewLeadNotes}
            editable={!isSaving}
            placeholder="Notes"
            multiline
          />
          <Button title={isSaving ? 'Saving...' : 'Save Lead'} onPress={saveNewLead} disabled={isSaving} />
          {addLeadMessage ? <Text style={styles.status}>{addLeadMessage}</Text> : null}
        </View>
      )}
      <Modal
        visible={captureModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeCaptureModal}
      >
        <TouchableWithoutFeedback onPress={closeCaptureModal}>
          <View style={styles.modalBackdrop}>
            <TouchableWithoutFeedback onPress={() => undefined}>
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>Quick Capture</Text>
                <TextInput
                  style={styles.modalInput}
                  value={captureName}
                  onChangeText={setCaptureName}
                  placeholder="Unknown"
                  editable={!isCapturingLead}
                  returnKeyType="next"
                />
                <TextInput
                  style={styles.modalInput}
                  value={capturePhone}
                  onChangeText={setCapturePhone}
                  placeholder="Phone (required)"
                  keyboardType="phone-pad"
                  editable={!isCapturingLead}
                  returnKeyType="next"
                />
                <TextInput
                  style={styles.modalInput}
                  value={captureNotes}
                  onChangeText={setCaptureNotes}
                  placeholder="Quick notes (optional)"
                  editable={!isCapturingLead}
                />
                {captureError ? <Text style={styles.modalError}>{captureError}</Text> : null}
                <View style={styles.modalActions}>
                  <Button title="Cancel" onPress={closeCaptureModal} disabled={isCapturingLead} />
                  <Button
                    title={isCapturingLead ? 'Saving...' : 'Save Lead'}
                    onPress={() => void saveQuickLead()}
                    disabled={isCapturingLead}
                  />
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 24,
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addLeadLink: {
    color: '#2563EB',
    fontSize: 16,
    marginBottom: 16,
  },
  floatingAddButton: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  floatingAddButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  nowWorkingCard: {
    borderWidth: 1,
    borderColor: '#2563EB',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    backgroundColor: '#EFF6FF',
    gap: 4,
  },
  nowWorkingName: {
    fontSize: 18,
    color: '#111827',
    fontWeight: '600',
  },
  nowWorkingPhone: {
    fontSize: 15,
    color: '#1F2937',
    marginTop: 2,
  },
  nowWorkingStatus: {
    fontSize: 13,
    color: '#111827',
    marginTop: 4,
    fontWeight: '600',
  },
  nowWorkingNotes: {
    fontSize: 13,
    color: '#374151',
    marginTop: 2,
  },
  queueHintText: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 4,
  },
  nowWorkingButtonRow: {
    marginTop: 8,
  },
  inlineLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  inlineLoadingText: {
    fontSize: 13,
    color: '#374151',
  },
  errorBanner: {
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    gap: 8,
  },
  errorBannerText: {
    fontSize: 13,
    color: '#991B1B',
  },
  status: {
    fontSize: 14,
    marginTop: 8,
  },
  caughtUpText: {
    fontSize: 14,
    color: '#065F46',
    fontWeight: '600',
  },
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonRow: {
    marginTop: 10,
  },
  listContent: {
    paddingBottom: 90,
  },
  detailContainer: {
    flex: 1,
    gap: 10,
  },
  detailKeyboardContainer: {
    flex: 1,
  },
  backLink: {
    color: '#2563EB',
    marginBottom: 8,
  },
  card: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  statusBadge: {
    alignSelf: 'flex-start',
    marginBottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
    fontSize: 12,
    color: '#111827',
  },
  queueLabel: {
    fontSize: 12,
    marginBottom: 6,
    color: '#1F2937',
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  meta: {
    fontSize: 14,
    color: '#4B5563',
  },
  fieldLabel: {
    fontSize: 13,
    color: '#6B7280',
  },
  fieldValue: {
    fontSize: 16,
    marginBottom: 4,
  },
  notesInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    minHeight: 110,
    padding: 10,
    textAlignVertical: 'top',
    backgroundColor: '#FFFFFF',
  },
  statusPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusOption: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
  },
  statusOptionActive: {
    borderColor: '#2563EB',
    backgroundColor: '#DBEAFE',
  },
  statusOptionText: {
    fontSize: 12,
    color: '#111827',
  },
  quickTextTemplateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickTextTemplateButton: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
  },
  quickTextTemplateButtonActive: {
    borderColor: '#2563EB',
    backgroundColor: '#DBEAFE',
  },
  quickTextTemplateText: {
    fontSize: 12,
    color: '#111827',
  },
  quickTextButtonRow: {
    marginTop: 2,
  },
  quickTextMessage: {
    fontSize: 12,
    color: '#065F46',
  },
  saveButtonRow: {
    marginTop: 'auto',
    paddingTop: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  modalInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
  },
  modalNotesInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modalError: {
    color: '#B91C1C',
    fontSize: 13,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
});