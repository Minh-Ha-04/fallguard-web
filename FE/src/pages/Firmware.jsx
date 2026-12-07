// Bản firmware trên máy chủ để cập nhật qua mạng (OTA) – admin. Cập nhật từng thiết bị ở Thiết bị → Thông số.
import { useCallback, useEffect, useState } from 'react';
import { Button, Flex, Input, Modal, Popconfirm, Table, Tooltip, Upload, App, Form } from 'antd';
import { DeleteOutlined, InboxOutlined, UploadOutlined } from '@ant-design/icons';
import { api, errMsg } from '../api.js';
import { PageHeader, Panel } from '../components/ui.jsx';
import { fmtTime } from '../constants.js';

export default function Firmware() {
    const { message } = App.useApp();
    const [rows, setRows] = useState([]);
    const [open, setOpen] = useState(false);
    const [file, setFile] = useState(null);
    const [busy, setBusy] = useState(false);
    const [form] = Form.useForm();

    const load = useCallback(() => api.get('/firmware').then((r) => setRows(r.data)).catch((e) => message.error(errMsg(e))), [message]);
    useEffect(() => { load(); }, [load]);

    function close() {
        setOpen(false);
        setFile(null);
        form.resetFields();
    }

    async function upload(v) {
        if (!file) {
            message.warning('Chọn file .bin');
            return;
        }
        const fd = new FormData();
        fd.append('file', file);
        if (v.version) fd.append('version', v.version);
        if (v.notes) fd.append('notes', v.notes);
        setBusy(true);
        try {
            const r = await api.post('/firmware', fd);
            message.success(`Đã tải lên phiên bản ${r.data.version}`);
            close();
            load();
        } catch (err) {
            message.error(errMsg(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(f) {
        await api.delete(`/firmware/${encodeURIComponent(f.file)}`).catch((e) => message.error(errMsg(e)));
        load();
    }

    return (
        <>
            <PageHeader title="Firmware" count={rows.length}
                extra={<Button type="primary" icon={<UploadOutlined />} onClick={() => setOpen(true)}>Tải lên</Button>} />
            <Panel styles={{ body: { padding: 0 } }}>
                <Table rowKey="file" dataSource={rows} pagination={false} locale={{ emptyText: 'Chưa có bản firmware' }} columns={[
                    { title: 'Phiên bản', dataIndex: 'version', render: (v) => <b>{v}</b> },
                    { title: 'Kích thước', dataIndex: 'size', width: 120, align: 'right', render: (v) => `${(v / 1024).toFixed(0)} KB` },
                    { title: 'SHA-256', dataIndex: 'sha256', width: 190, render: (v) => <span className="mono sub">{v.slice(0, 16)}…</span> },
                    { title: 'Ghi chú', dataIndex: 'notes', render: (v) => v || <span className="muted">—</span> },
                    { title: 'Tải lên', dataIndex: 'uploaded_at', width: 220, render: (v, r) => <span className="sub">{fmtTime(v)} · {r.uploaded_by}</span> },
                    {
                        title: '', key: 'x', width: 56, align: 'right',
                        render: (_, f) => (
                            <Popconfirm title="Xoá bản này?" okText="Xoá" cancelText="Huỷ" okButtonProps={{ danger: true }} onConfirm={() => remove(f)}>
                                <Tooltip title="Xoá"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                            </Popconfirm>
                        ),
                    },
                ]} />
            </Panel>
            <Modal title="Tải lên firmware" open={open} onCancel={close} onOk={() => form.submit()} okText="Tải lên" cancelText="Huỷ"
                confirmLoading={busy}>
                <Form form={form} layout="vertical" onFinish={upload}>
                    <Form.Item>
                        <Upload.Dragger accept=".bin" maxCount={1} beforeUpload={(f) => { setFile(f); return false; }}
                            onRemove={() => setFile(null)} fileList={file ? [file] : []}>
                            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                            <p className="ant-upload-text">Kéo thả hoặc bấm để chọn file .bin</p>
                        </Upload.Dragger>
                    </Form.Item>
                    <Flex gap={12}>
                        <Form.Item name="version" label="Phiên bản" style={{ flex: 1 }}><Input placeholder="Tự đọc từ file" /></Form.Item>
                        <Form.Item name="notes" label="Ghi chú" style={{ flex: 2 }}><Input /></Form.Item>
                    </Flex>
                </Form>
            </Modal>
        </>
    );
}
